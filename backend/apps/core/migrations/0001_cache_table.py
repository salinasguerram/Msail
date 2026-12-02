"""
Tabla de la caché compartida (CACHES en settings: DatabaseCache «msail_cache»).
Se crea con una migración —y no solo con `manage.py createcachetable`— para que cualquier base nueva la tenga
al correr `migrate`, y para que el paso de RLS de después del migrate (apps/core/rls.py) la proteja como al resto.
"""

from django.core.management import call_command
from django.db import migrations


def create_cache_table(apps, schema_editor):
    call_command("createcachetable", database=schema_editor.connection.alias, verbosity=0)


def drop_cache_table(apps, schema_editor):
    schema_editor.execute("DROP TABLE IF EXISTS msail_cache")


class Migration(migrations.Migration):
    dependencies = []

    operations = [migrations.RunPython(create_cache_table, drop_cache_table)]
