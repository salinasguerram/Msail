"""
Búsqueda de la Tienda sin tildes: cada producto guarda su nombre, descripción y tienda normalizados (`search_text`)
y se busca con `search_text LIKE '%palabra%'`, igual que regatas, marinas, noticias y profesionales.

En Postgres (Supabase) se suma el índice de trigramas para que esa búsqueda no lea la tabla entera.
"""

from django.db import migrations, models


def fill_search_text(apps, schema_editor):
    Product = apps.get_model("store", "Product")
    from apps.core.text import normalize

    for product in Product.objects.select_related("seller").only("id", "title", "description", "seller__name"):
        text = normalize(" ".join(p for p in [product.title, product.description, product.seller.name] if p))
        Product.objects.filter(pk=product.pk).update(search_text=text)


def create_index(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        # pg_trgm ya lo instaló core.0002 (en Supabase, en el esquema «extensions»).
        cursor.execute(
            "SELECT n.nspname FROM pg_opclass c JOIN pg_namespace n ON n.oid = c.opcnamespace WHERE c.opcname = 'gin_trgm_ops'"
        )
        opclass = f'"{cursor.fetchone()[0]}".gin_trgm_ops'
    schema_editor.execute(f"CREATE INDEX IF NOT EXISTS store_product_search_trgm ON store_product USING gin (search_text {opclass})")


def drop_index(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("DROP INDEX IF EXISTS store_product_search_trgm")


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0002_search_trigram_indexes"),
        ("store", "0002_data_rules"),
    ]

    operations = [
        migrations.AddField(
            model_name="product",
            name="search_text",
            field=models.TextField(blank=True, default="", editable=False),
        ),
        migrations.RunPython(fill_search_text, migrations.RunPython.noop),
        migrations.RunPython(create_index, drop_index),
    ]
