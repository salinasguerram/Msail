"""
Índices para el buscador de regatas, marinas, noticias y profesionales.

Cada uno guarda su texto de búsqueda ya normalizado (`search_text`, sin tildes y en minúsculas) y se busca con
`search_text LIKE '%palabra%'`. Sin índice, Postgres lee la tabla entera en cada búsqueda; con un índice de trigramas
(pg_trgm) encuentra las filas directamente, aunque la palabra esté en el medio del texto.

Solo en Postgres (Supabase): en SQLite (tests y desarrollo local) no hace nada.
"""

from django.db import migrations

TABLES = ["events_event", "marinas_marina", "news_article", "professionals_professional"]


def create(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        # Supabase guarda las extensiones en el esquema "extensions"; si no existe (otro Postgres), va en el de siempre.
        cursor.execute("SELECT 1 FROM pg_namespace WHERE nspname = 'extensions'")
        schema = " WITH SCHEMA extensions" if cursor.fetchone() else ""
        cursor.execute(f"CREATE EXTENSION IF NOT EXISTS pg_trgm{schema}")
        # El operador de trigramas con su esquema, esté donde esté instalada la extensión.
        cursor.execute(
            "SELECT n.nspname FROM pg_opclass c JOIN pg_namespace n ON n.oid = c.opcnamespace WHERE c.opcname = 'gin_trgm_ops'"
        )
        opclass = f'"{cursor.fetchone()[0]}".gin_trgm_ops'
    for table in TABLES:
        schema_editor.execute(f"CREATE INDEX IF NOT EXISTS {table}_search_trgm ON {table} USING gin (search_text {opclass})")


def drop(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for table in TABLES:
        schema_editor.execute(f"DROP INDEX IF EXISTS {table}_search_trgm")


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0001_cache_table"),
        ("events", "0017_evententry"),
        ("marinas", "0006_marinareview"),
        ("news", "0003_article_followers_notified_alter_article_body"),
        ("professionals", "0004_data_rules"),
    ]

    operations = [migrations.RunPython(create, drop)]
