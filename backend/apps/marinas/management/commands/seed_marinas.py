"""
Marinas reales para probar el directorio (datos de fuentes públicas, noviembre de 2026).

Uso: python manage.py seed_marinas   (después de seed_base)
Se puede correr varias veces; actualiza en lugar de duplicar.

- Las fuentes (sitios de las marinas y guías náuticas) no siempre coinciden: se cargó el valor oficial
  o el más conservador, y se dejó vacío lo que no estaba claro. Todas quedan como "sin confirmar"
  hasta que el equipo de MSAIL las valide con cada marina.
- Los servicios marcados son los que informan las fuentes; lo no marcado es "no informado".
- Las coordenadas son aproximadas. Sin fotos: se suben desde el panel.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.text import slugify

from apps.geo.models import Country, Region
from apps.marinas.models import SERVICE_KEYS, Marina

MARINAS = [
    {
        "name": "Puerto Portals",
        "country": "ES", "region": "balearic-islands-palma", "city": "Calvià (Mallorca)",
        "lat": 39.5306, "lng": 2.5672,
        "website": "https://www.puertoportals.com",
        "berths": 640, "max_length": 60,
        "services": ["water", "electricity", "showers", "fuel", "wifi", "laundry", "security", "boatyard"],
        "description": "Marina de lujo al suroeste de Palma, con amarres para esloras de hasta 60 m.",
    },
    {
        "name": "Marina Port Vell",
        "country": "ES", "region": "catalonia-barcelona", "city": "Barcelona",
        "lat": 41.3767, "lng": 2.1840,
        "website": "https://www.marinaportvellbarcelona.com",
        "max_length": 190, "max_draft": 12,
        "services": ["water", "electricity", "showers", "fuel", "wifi", "laundry", "security"],
        "description": "Marina para superyates en el centro de Barcelona, con repostaje directo en el amarre.",
    },
    {
        "name": "Cowes Yacht Haven",
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes",
        "lat": 50.7625, "lng": -1.2972,
        "phone": "+44 1983 299975", "vhf": "80",
        "max_length": 40, "max_draft": 3.5,
        "services": ["water", "electricity", "showers", "wifi", "laundry"],
        "description": "En el centro de Cowes, sede habitual de la Cowes Week y de la largada del Fastnet.",
    },
    {
        "name": "Safe Harbor Newport Shipyard",
        "country": "US", "region": "rhode-island-newport", "city": "Newport",
        "lat": 41.4926, "lng": -71.3203,
        "website": "https://shmarinas.com/safe-harbor-newport-shipyard",
        "phone": "+1 401 846 6002", "vhf": "9",
        "max_length": 111, "max_draft": 7.3,
        "services": ["water", "electricity", "showers", "fuel", "boatyard"],
        "description": "Astillero y marina en el puerto de Newport, con amarres de hasta 365 pies (111 m).",
    },
    {
        "name": "Miami Beach Marina",
        "country": "US", "region": "florida-miami", "city": "Miami Beach",
        "lat": 25.7725, "lng": -80.1378,
        "berths": 385, "max_length": 76, "max_draft": 3.6,
        "services": ["water", "electricity", "fuel", "wifi", "security"],
        "description": "En South Beach, a la entrada de Government Cut, con amarres de hasta 250 pies (76 m).",
    },
    {
        "name": "Marina da Glória",
        "country": "BR", "region": "rio-de-janeiro", "city": "Río de Janeiro",
        "lat": -22.9200, "lng": -43.1700,
        "berths": 415,
        "services": [],
        "description": "En la bahía de Guanabara, frente al Pan de Azúcar. Fue sede de vela de los Juegos Olímpicos de 2016.",
    },
]

# ---- Ampliación de noviembre de 2026: marinas de OpenStreetMap en los centros de regata, con sitio web que
# respondió (si el sitio no respondía, queda sin web). Teléfono y canal VHF solo si figuran en OpenStreetMap.
# Servicios y pernocte sin marcar ("no informado") hasta confirmarlos con cada marina.
# nombre, tipo, país, región, ciudad, lat, lng, web, teléfono, VHF, amarres, descripción
NEW_MARINAS = [
    # Sudamérica y México
    ("Puerto de Yates de Colonia", "marina", "UY", None, "Colonia del Sacramento", -34.4685, -57.8523,
     "https://www.anp.com.uy/inicio/puertos/deportivos/puerto-de-yates-de-colonia", "", "", None,
     "Puerto deportivo de la Administración Nacional de Puertos, frente a Buenos Aires sobre el Río de la Plata."),
    ("Marina do Engenho", "marina", "BR", None, "Paraty", -23.2290, -44.6938, "http://www.marinadoengenho.com.br", "", "", None,
     "Marina en la bahía de Paraty (Río de Janeiro)."),
    ("Iate Clube Aquidabã", "club", "BR", None, "Angra dos Reis", -23.0050, -44.3056, "", "+55 24 3365 1870", "", None,
     "Club náutico con amarras en Angra dos Reis."),
    ("Marina Porto Seguro", "marina", "BR", None, "São Sebastião", -23.8220, -45.4113, "http://www.marinaportoseguro.com.br",
     "+55 12 3862 6676", "", None, "Marina sobre el canal de São Sebastião, frente a Ilhabela."),
    ("Bahia Marina", "marina", "BR", None, "Salvador", -12.9787, -38.5206, "", "+55 71 3320 8888", "", None,
     "Marina en la bahía de Todos os Santos, en el centro de Salvador."),
    ("Paradise Village Marina", "marina", "MX", None, "Nuevo Vallarta", 20.6914, -105.2935, "https://www.paradisevillagemarina.com",
     "", "", None, "Marina en la bahía de Banderas, junto al Vallarta Yacht Club."),
    # Estados Unidos
    ("Bahia Mar Yachting Center", "marina", "US", None, "Fort Lauderdale", 26.1117, -80.1076, "https://bahiamaryachtingcenter.com",
     "+1 954 627 6309", "", None, "Marina sobre el Intracoastal Waterway, una de las sedes del Fort Lauderdale International Boat Show."),
    ("Pier Sixty-Six Marina", "marina", "US", None, "Fort Lauderdale", 26.1018, -80.1171, "https://www.piersixtysixmarina.com",
     "", "", None, "Marina para yates grandes cerca de Port Everglades."),
    ("Lauderdale Marina", "marina", "US", None, "Fort Lauderdale", 26.1035, -80.1201, "https://www.lauderdalemarina.com",
     "", "", None, "Marina con combustible, servicio técnico y venta de embarcaciones."),
    ("Sunset Harbour Yacht Club", "marina", "US", "florida-miami", "Miami Beach", 25.7951, -80.1458, "https://sunsetharbouryc.com",
     "+1 305 398 6800", "", None, "Marina en el lado de la bahía de Miami Beach."),
    ("Rickenbacker Marina", "marina", "US", "florida-miami", "Key Biscayne", 25.7456, -80.1742, "https://www.rmimarina.com",
     "", "", None, "Marina en Virginia Key, sobre la bahía de Biscayne."),
    ("Grove Harbour Marina", "marina", "US", "florida-miami", "Miami (Coconut Grove)", 25.7302, -80.2343, "https://groveharbourmarina.com",
     "", "", None, "Marina en Coconut Grove, cerca de los clubes de la Bacardi Cup."),
    ("Miamarina at Bayside", "marina", "US", "florida-miami", "Miami", 25.7786, -80.1847,
     "https://miamigov.com/Government/Departments-Organizations/Real-Estate-Asset-Management-DREAM/Marinas/Miamarina-at-Bayside",
     "+1 305 960 5180", "", None, "Marina municipal en el centro de Miami, junto a Bayside."),
    ("Yacht Haven Annapolis", "marina", "US", "maryland-annapolis", "Annapolis", 38.9743, -76.4810, "http://yachthavenannapolis.com",
     "+1 410 267 7654", "", None, "Marina en Annapolis, sobre la bahía de Chesapeake."),
    ("Bert Jabin's Yacht Yard", "marina", "US", "maryland-annapolis", "Annapolis", 38.9599, -76.4820, "https://www.bjyy.com",
     "+1 410 268 9667", "16", None, "Astillero y marina con servicio completo en Back Creek."),
    ("Shelter Cove Marina", "marina", "US", "california-san-diego", "San Diego", 32.7197, -117.2219, "https://www.sheltercovemarina.com",
     "", "", 160, "Marina en Shelter Island, bahía de San Diego."),
    ("Harbor Island West Marina", "marina", "US", "california-san-diego", "San Diego", 32.7257, -117.2056, "https://harborislandwest.com",
     "", "", None, "Marina en Harbor Island, bahía de San Diego."),
    ("Clipper Yacht Harbor", "marina", "US", None, "Sausalito", 37.8705, -122.4981, "https://clipperyacht.com",
     "", "", None, "Marina en Sausalito, en la bahía de San Francisco."),
    ("Schoonmaker Point Marina", "marina", "US", None, "Sausalito", 37.8635, -122.4895, "", "+1 415 331 5550", "", 161,
     "Marina en Sausalito, en la bahía de San Francisco."),
    ("South Beach Harbor", "marina", "US", None, "San Francisco", 37.7802, -122.3861, "http://www.southbeachharbor.com",
     "+1 415 495 4911", "", None, "Marina del puerto de San Francisco, junto al estadio Oracle Park."),
    ("Pier 39 Marina", "marina", "US", None, "San Francisco", 37.8098, -122.4097, "https://pier39marina.com",
     "", "", None, "Marina en Fisherman's Wharf, en el frente costero de San Francisco."),
    # Europa
    ("Club de Mar Mallorca", "marina", "ES", "balearic-islands-palma", "Palma", 39.5552, 2.6258, "https://www.clubdemar-mallorca.com",
     "+34 971 403 611", "", None, "Marina y astillero en la bahía de Palma."),
    ("Marina Port de Mallorca", "marina", "ES", "balearic-islands-palma", "Palma", 39.5640, 2.6294, "https://www.portdemallorca.com",
     "+34 971 289 693", "9", None, "Marina en el paseo marítimo de Palma."),
    ("Port Calanova", "marina", "ES", "balearic-islands-palma", "Palma", 39.5489, 2.5989, "https://www.portcalanova.com",
     "+34 971 402 512", "9", None, "Puerto deportivo y escuela de vela en Cala Nova, al oeste de Palma."),
    ("Club Nàutic s'Arenal", "club", "ES", "balearic-islands-palma", "s'Arenal (Llucmajor)", 39.5008, 2.7484, "https://www.cnarenal.com",
     "+34 971 440 142", "9", None, "Club náutico con amarres en el este de la bahía de Palma."),
    ("Port Olímpic de Barcelona", "marina", "ES", "catalonia-barcelona", "Barcelona", 41.3861, 2.2005, "https://portolimpic.barcelona",
     "+34 933 561 016", "9", None, "Puerto construido para la vela de los Juegos Olímpicos de 1992."),
    ("Marina Vela Barcelona", "marina", "ES", "catalonia-barcelona", "Barcelona", 41.3654, 2.1877, "https://marinavela.com",
     "+34 931 166 616", "9", None, "Marina junto al Hotel W, en la bocana del puerto de Barcelona."),
    ("Port Fòrum Sant Adrià", "marina", "ES", "catalonia-barcelona", "Sant Adrià de Besòs", 41.4124, 2.2290, "http://portforum.com",
     "+34 933 562 725", "", None, "Marina en la zona del Fòrum, al norte de Barcelona."),
    ("La Marina de València", "marina", "ES", None, "Valencia", 39.4596, -0.3199, "", "", "", None,
     "Dársena deportiva de Valencia, sede de la America's Cup de 2007 y 2010."),
    ("MDL Port Hamble Marina", "marina", "GB", None, "Hamble", 50.8610, -1.3123, "https://www.mdlmarinas.co.uk/mdl-port-hamble-marina/",
     "+44 23 8045 2741", "", 310, "Marina sobre el río Hamble, frente al Solent."),
    ("Port de Saint-Tropez", "marina", "FR", "french-riviera-saint-tropez", "Saint-Tropez", 43.2719, 6.6358, "https://www.portsainttropez.com",
     "", "", None, "El puerto de Saint-Tropez, sede de Les Voiles de Saint-Tropez."),
    ("Port Santa Lucia", "marina", "FR", None, "Saint-Raphaël", 43.4127, 6.7805, "https://portsdesaintraphael.com/port-santa-lucia/",
     "", "", 1500, "Puerto deportivo de Saint-Raphaël, en la Costa Azul."),
    ("Marina di Porto Cervo", "marina", "IT", "sardinia-porto-cervo", "Porto Cervo", 41.1347, 9.5327, "https://marinadiportocervo.com",
     "+39 0789 905 602", "", None, "La marina de Porto Cervo, sede del Yacht Club Costa Smeralda."),
    ("Marina di Portisco", "marina", "IT", None, "Portisco (Cerdeña)", 41.0335, 9.5242, "", "+39 0789 33520", "69", 582,
     "Marina en la costa noreste de Cerdeña, al sur de Porto Cervo."),
    ("Marina di Porto Rotondo", "marina", "IT", None, "Porto Rotondo (Cerdeña)", 41.0296, 9.5433, "https://www.marinadiportorotondo.it/en/",
     "+39 0789 34203", "9", None, "Marina en el golfo de Cugnana, Cerdeña."),
    ("Marina Porto Antico", "marina", "IT", None, "Génova", 44.4116, 8.9248, "https://marinaportoantico.it", "", "", None,
     "Marina en el puerto antiguo de Génova."),
    ("Olympiahafen Schilksee", "marina", "DE", None, "Kiel", 54.4303, 10.1711,
     "https://www.sporthafen-kiel.de/sporthaefen/olympiahafen-schilksee", "+49 431 2604 8421", "", None,
     "Puerto construido para la vela de los Juegos Olímpicos de 1972; sede de la Kieler Woche."),
    ("Marina de Cascais", "marina", "PT", None, "Cascais", 38.6923, -9.4174, "https://www.marinacascais.com", "", "", None,
     "Marina en la desembocadura del Tajo, a unos 30 km de Lisboa."),
    ("Muelle Deportivo de Las Palmas", "marina", "ES", None, "Las Palmas de Gran Canaria", 28.1264, -15.4258, "",
     "+34 928 300 400", "", None, "Puerto deportivo de Las Palmas, punto de partida de muchas travesías al Caribe."),
    # Oceanía y Medio Oriente
    ("d'Albora Rushcutters Bay Marina", "marina", "AU", "sydney", "Sídney", -33.8733, 151.2341, "", "", "", None,
     "Marina en Rushcutters Bay, junto al Cruising Yacht Club of Australia."),
    ("Sydney Superyacht Marina", "marina", "AU", "sydney", "Sídney", -33.8696, 151.1808, "https://superyachtmarina.com.au",
     "", "", None, "Marina para superyates en Rozelle Bay, puerto de Sídney."),
    ("Birkenhead Point Marina", "marina", "AU", "sydney", "Sídney (Drummoyne)", -33.8561, 151.1641,
     "https://www.birkenheadpointmarina.com.au", "", "", None, "Marina en Iron Cove, puerto de Sídney."),
    ("Westhaven Marina", "marina", "NZ", "auckland", "Auckland", -36.8387, 174.7479, "https://www.westhaven.co.nz",
     "+64 9 360 5870", "", None, "Una de las marinas más grandes del hemisferio sur, junto al puente del puerto de Auckland."),
    ("Silo Marina", "marina", "NZ", "auckland", "Auckland", -36.8392, 174.7535, "https://silomarina.co.nz",
     "+64 9 355 7479", "", None, "Marina en Wynyard Quarter, en el centro de Auckland."),
    ("D-Marin Marsa Al Arab", "marina", "AE", None, "Dubái", 25.1459, 55.1901, "https://www.d-marin.com/en/marinas/marsa-al-arab/",
     "+971 55 531 0071", "16", None, "Marina junto al Burj Al Arab, en Jumeirah."),
]
MARINAS += [
    {
        "name": name, "kind": kind, "country": iso, "region": region, "city": city, "lat": lat, "lng": lng,
        "website": web, "phone": phone, "vhf": vhf, "berths": berths, "services": [], "overnight": False,
        "description": description,
    }
    for name, kind, iso, region, city, lat, lng, web, phone, vhf, berths, description in NEW_MARINAS
]


class Command(BaseCommand):
    help = "Carga marinas reales para el directorio (requiere seed_base)."

    @transaction.atomic
    def handle(self, *args, **options):
        countries = {c.iso_code: c for c in Country.objects.all()}
        missing = sorted({m["country"] for m in MARINAS} - countries.keys())
        if missing:
            self.stderr.write(self.style.ERROR(f"Faltan países {missing}: corré primero `manage.py seed_base`."))
            return
        created = 0
        for data in MARINAS:
            country = countries[data["country"]]
            fields = {
                "name": data["name"],
                "kind": data.get("kind", "marina"),
                "country": country,
                "region": Region.objects.filter(country=country, slug=data["region"]).first(),
                "city": data["city"],
                "latitude": data["lat"],
                "longitude": data["lng"],
                "website": data.get("website", ""),
                "phone": data.get("phone", ""),
                "vhf_channel": data.get("vhf", ""),
                "berths": data.get("berths"),
                "max_length_m": data.get("max_length"),
                "max_draft_m": data.get("max_draft"),
                "description": data["description"],
                "verified": False,
                **{service: service in data["services"] for service in SERVICE_KEYS},
                # Las primeras seis reciben barcos de visita que pasan la noche a bordo; en las nuevas queda sin informar.
                "overnight": data.get("overnight", True),
            }
            _marina, was_created = Marina.objects.update_or_create(slug=slugify(data["name"]), defaults=fields)
            created += was_created
        self.stdout.write(self.style.SUCCESS(f"{len(MARINAS)} marinas cargadas ({created} nuevas)."))
