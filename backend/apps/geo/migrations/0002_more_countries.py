"""
Los 65 países de la lista de Miguel para Eventos → Países (dic-2026). Agrega los que faltaban y renombra
«Reino Unido» a «Gran Bretaña», como lo llama World Sailing. No toca los países que ya existen (ni sus coordenadas).
"""

from django.db import migrations

# iso, nombre ES, nombre EN, continente, lat, lng (centro aproximado del país; Tahití: la isla)
NEW_COUNTRIES = [
    ("AT", "Austria", "Austria", "EU", 47.5, 14.6),
    ("BE", "Bélgica", "Belgium", "EU", 50.5, 4.5),
    ("CH", "Suiza", "Switzerland", "EU", 46.8, 8.2),
    ("CN", "China", "China", "AS", 35.9, 104.2),
    ("CO", "Colombia", "Colombia", "SA", 4.6, -74.1),
    ("CU", "Cuba", "Cuba", "NA", 21.5, -79.5),
    ("CY", "Chipre", "Cyprus", "EU", 35.1, 33.4),
    ("CZ", "Chequia", "Czechia", "EU", 49.8, 15.5),
    ("DO", "República Dominicana", "Dominican Republic", "NA", 18.7, -70.2),
    ("EC", "Ecuador", "Ecuador", "SA", -1.8, -78.2),
    ("EE", "Estonia", "Estonia", "EU", 58.6, 25.0),
    ("EG", "Egipto", "Egypt", "AF", 26.8, 30.8),
    ("FI", "Finlandia", "Finland", "EU", 61.9, 25.7),
    ("GT", "Guatemala", "Guatemala", "NA", 15.8, -90.2),
    ("HU", "Hungría", "Hungary", "EU", 47.2, 19.5),
    ("ID", "Indonesia", "Indonesia", "AS", -0.8, 113.9),
    ("IE", "Irlanda", "Ireland", "EU", 53.4, -8.2),
    ("IN", "India", "India", "AS", 20.6, 79.0),
    ("KR", "Corea del Sur", "South Korea", "AS", 36.5, 127.8),
    ("LT", "Lituania", "Lithuania", "EU", 55.2, 23.9),
    ("MA", "Marruecos", "Morocco", "AF", 31.8, -7.1),
    ("MM", "Myanmar", "Myanmar", "AS", 21.9, 96.0),
    ("MY", "Malasia", "Malaysia", "AS", 4.2, 102.0),
    ("NO", "Noruega", "Norway", "EU", 60.5, 8.5),
    ("OM", "Omán", "Oman", "AS", 21.5, 55.9),
    ("PF", "Tahití", "Tahiti", "OC", -17.7, -149.4),
    ("PH", "Filipinas", "Philippines", "AS", 12.9, 121.8),
    ("PR", "Puerto Rico", "Puerto Rico", "NA", 18.2, -66.6),
    ("SC", "Seychelles", "Seychelles", "AF", -4.7, 55.5),
    ("SG", "Singapur", "Singapore", "AS", 1.35, 103.8),
    ("SI", "Eslovenia", "Slovenia", "EU", 46.2, 15.0),
    ("SX", "Sint Maarten", "Sint Maarten", "NA", 18.04, -63.07),
    ("TH", "Tailandia", "Thailand", "AS", 15.9, 101.0),
    ("TR", "Turquía", "Türkiye", "AS", 39.0, 35.2),
    ("UA", "Ucrania", "Ukraine", "EU", 48.4, 31.2),
    ("VE", "Venezuela", "Venezuela", "SA", 6.4, -66.6),
    ("VG", "Islas Vírgenes Británicas", "British Virgin Islands", "NA", 18.4, -64.6),
]


def add_countries(apps, schema_editor):
    Country = apps.get_model("geo", "Country")
    for iso, name_es, name_en, continent, lat, lng in NEW_COUNTRIES:
        Country.objects.get_or_create(
            iso_code=iso,
            defaults={"name_es": name_es, "name_en": name_en, "continent": continent, "latitude": lat, "longitude": lng},
        )
    Country.objects.filter(iso_code="GB", name_es="Reino Unido").update(name_es="Gran Bretaña", name_en="Great Britain")


def undo(apps, schema_editor):
    Country = apps.get_model("geo", "Country")
    Country.objects.filter(iso_code="GB", name_es="Gran Bretaña").update(name_es="Reino Unido", name_en="United Kingdom")
    # Los países agregados quedan: pueden tener regatas, clubes o perfiles apuntándolos.


class Migration(migrations.Migration):
    dependencies = [("geo", "0001_initial")]
    operations = [migrations.RunPython(add_countries, undo)]
