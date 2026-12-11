from django.db import migrations

from apps.professionals.models import DEFAULT_SPECIALTIES


def apply_names(apps, schema_editor):
    """Nombres de la maqueta de Servicios de Miguel (Mecánica naval, Profesores de vela, Inspección precompra) y la
    nueva especialidad Guardería de invierno, al final de la lista."""
    Specialty = apps.get_model("professionals", "Specialty")
    for order, (slug, name_es, name_en, icon) in enumerate(DEFAULT_SPECIALTIES):
        Specialty.objects.update_or_create(slug=slug, defaults={"name_es": name_es, "name_en": name_en, "icon": icon, "order": order})


class Migration(migrations.Migration):
    dependencies = [
        ("professionals", "0004_data_rules"),
    ]

    operations = [
        migrations.RunPython(apply_names, migrations.RunPython.noop),
    ]
