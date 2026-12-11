"""
Carga clubes de vela reales para probar la app (selector de club, mapa y planeta).

Uso: python manage.py seed_clubs   (después de seed_base)
Se puede correr varias veces; actualiza en lugar de duplicar.

- Sitio web y año de fundación se cargan solo cuando una fuente los confirmó; si no, quedan vacíos.
- Las coordenadas son aproximadas (nivel puerto/barrio), suficientes para ubicarlos en el mapa.
- Ninguno queda "verificado": eso lo marca el equipo de MSAIL al confirmar los datos con cada club.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.text import slugify

from apps.geo.models import Country, Region
from apps.sailing.models import Club

# nombre, país, slug de región (o None), ciudad, dirección, web, año, lat, lng
CLUBS = [
    # Sudamérica
    ("Cofradía Náutica del Pacífico Austral", "CL", "valparaiso-papudo", "Algarrobo",
     "Almirante José Toribio Merino 3877", "https://www.cofradianautica.cl", None, -33.3612, -71.6859),
    ("Yacht Club Argentino", "AR", "buenos-aires", "Buenos Aires",
     "Dársena Norte, Espigón Sudeste", "http://www.yca.org.ar", 1883, -34.5933, -58.3698),
    ("Iate Clube do Rio de Janeiro", "BR", "rio-de-janeiro", "Río de Janeiro",
     "Av. Pasteur 333, Urca", "https://www.icrj.com.br", 1920, -22.9481, -43.1689),
    # Estados Unidos: dos en Rhode Island y dos en Florida para ver clubes cercanos en el mapa
    ("Ida Lewis Yacht Club", "US", "rhode-island-newport", "Newport",
     "Lime Rock, Wellington Avenue", "https://www.ilyc.org", 1928, 41.4826, -71.3299),
    ("New York Yacht Club · Harbour Court", "US", "rhode-island-newport", "Newport",
     "5 Halidon Avenue", "https://nyyc.org", 1844, 41.4757, -71.3286),
    ("Coral Reef Yacht Club", "US", "florida-miami", "Miami",
     "2484 South Bayshore Drive, Coconut Grove", "https://www.coralreefyachtclub.org", None, 25.7303, -80.2338),
    ("Biscayne Bay Yacht Club", "US", "florida-miami", "Miami",
     "Coconut Grove", "", 1887, 25.7270, -80.2385),
    ("San Diego Yacht Club", "US", "california-san-diego", "San Diego",
     "1011 Anchorage Lane", "https://www.sdyc.org", 1886, 32.7186, -117.2330),
    ("St. Francis Yacht Club", "US", None, "San Francisco",
     "Marina Boulevard", "https://www.stfyc.com", 1927, 37.8071, -122.4466),
    # Europa
    ("Royal Yacht Squadron", "GB", "isle-of-wight-cowes", "Cowes",
     "The Castle, Cowes", "https://www.rys.org.uk", 1815, 50.7666, -1.3012),
    ("Real Club Náutico de Palma", "ES", "balearic-islands-palma", "Palma",
     "Muelle de San Pedro 1", "", 1948, 39.5667, 2.6366),
    ("Yacht Club Costa Smeralda", "IT", "sardinia-porto-cervo", "Porto Cervo",
     "Via della Marina", "https://www.yccs.it", 1967, 41.1372, 9.5366),
    ("Yacht Club de Monaco", "MC", None, "Mónaco",
     "Quai Louis II", "https://www.yacht-club-monaco.mc", 1953, 43.7378, 7.4284),

    # ---- Ampliación de noviembre de 2026: ubicaciones de OpenStreetMap y sitios web que respondieron.
    # Argentina
    ("Club Náutico San Isidro", "AR", "buenos-aires", "San Isidro", "", "https://cnsi.org.ar", 1910, -34.4397, -58.5271),
    ("Club de Veleros Barlovento", "AR", "buenos-aires", "San Isidro", "", "https://barlovento.org.ar", 1958, -34.4619, -58.5266),
    ("Club Náutico Olivos", "AR", "buenos-aires", "Olivos", "", "", None, -34.5051, -58.4754),
    ("Yacht Club Olivos", "AR", "buenos-aires", "Olivos", "", "", None, -34.5040, -58.4782),
    ("Club Náutico Mar del Plata", "AR", None, "Mar del Plata", "Puerto de Mar del Plata", "", None, -38.0418, -57.5380),
    # Uruguay
    ("Yacht Club Uruguayo", "UY", None, "Montevideo", "Puerto del Buceo", "https://ycu.org.uy", 1906, -34.9080, -56.1330),
    ("Yacht Club Punta del Este", "UY", None, "Punta del Este", "Puerto de Punta del Este", "", None, -34.9643, -54.9500),
    # Brasil
    ("Yacht Club Santo Amaro", "BR", None, "São Paulo", "Represa de Guarapiranga", "https://ycsa.com.br", None, -23.6813, -46.7180),
    ("Yacht Club de Ilhabela", "BR", None, "Ilhabela", "", "", None, -23.7800, -45.3570),
    ("Cabanga Iate Clube de Pernambuco", "BR", None, "Recife", "", "https://cabanga.com.br", None, -8.0800, -34.8910),
    ("Veleiros do Sul", "BR", None, "Porto Alegre", "", "https://www.veleirosdosul.com.br", None, -30.0958, -51.2574),
    ("Clube dos Jangadeiros", "BR", None, "Porto Alegre", "", "https://jangadeiros.com.br", None, -30.1095, -51.2620),
    ("Iate Clube de Santos", "BR", None, "Guarujá", "", "https://www.icsantos.com.br", None, -23.9885, -46.2846),
    ("Iate Clube de Brasília", "BR", None, "Brasília", "Lago Paranoá", "https://iateclubedebrasilia.com.br", 1960, -15.7779, -47.8600),
    # Chile y Perú
    ("Club de Yates Algarrobo", "CL", "valparaiso-papudo", "Algarrobo", "Av. Carlos Alessandri 2447", "https://www.cya.cl", None, -33.3626, -71.6718),
    ("Club de Yates Higuerillas", "CL", "valparaiso-papudo", "Concón", "", "https://www.cyh.cl", None, -32.9282, -71.5416),
    ("Yacht Club Peruano", "PE", None, "La Punta (Callao)", "", "", None, -12.0686, -77.1604),
    ("Club de Regatas Lima", "PE", None, "Chorrillos (Lima)", "", "https://crl.pe", None, -12.1666, -77.0330),
    # México
    ("Vallarta Yacht Club", "MX", None, "Nuevo Vallarta", "Paradise Village Marina", "https://www.vallartayachtclub.org", None, 20.6914, -105.2935),
    ("Club de Yates de Acapulco", "MX", None, "Acapulco", "Av. Costera Miguel Alemán", "", None, 16.8370, -99.9052),
    # Clubes asociados a la Federación Mexicana de Vela (fmv.mx/clubes-nauticos, diciembre de 2026), solo los que tienen
    # la ubicación confirmada en otra fuente. Coordenadas a nivel del lago o del malecón.
    ("Club de Yates de Chapala", "MX", None, "Chapala (Jalisco)", "Paseo Ramón Corona, 45900 Chapala", "", None, 20.2930, -103.1900),
    ("Club Náutico Avándaro", "MX", None, "Valle de Bravo", "Avándaro, presa de Valle de Bravo", "", 1956, 19.1850, -100.1180),
    ("Club Náutico Valle de Bravo", "MX", None, "Valle de Bravo", "Presa de Valle de Bravo", "", None, 19.1960, -100.1350),
    ("Club de Vela La Peña", "MX", None, "Valle de Bravo", "La Peña, presa de Valle de Bravo", "", 1968, 19.2020, -100.1300),
    ("Club de Vela Santa María", "MX", None, "Valle de Bravo", "Marina Nacional 201, Santa María Ahuacatlán", "", None, 19.2000, -100.1150),
    ("San Gaspar del Lago", "MX", None, "Valle de Bravo", "San Gaspar, presa de Valle de Bravo", "", None, 19.2220, -100.1350),
    # Estados Unidos y Canadá
    ("Annapolis Yacht Club", "US", "maryland-annapolis", "Annapolis", "2 Compromise Street", "https://www.annapolisyc.com", 1886, 38.9740, -76.4853),
    ("Chicago Yacht Club", "US", None, "Chicago", "400 East Monroe Street (Monroe Station)", "https://www.chicagoyachtclub.org", 1875, 41.8810, -87.6150),
    ("California Yacht Club", "US", None, "Marina del Rey", "", "https://calyachtclub.com", 1922, 33.9837, -118.4461),
    ("Long Beach Yacht Club", "US", None, "Long Beach", "", "https://www.lbyc.org", 1929, 33.7530, -118.1139),
    ("Newport Harbor Yacht Club", "US", None, "Newport Beach", "720 West Bay Avenue", "https://www.nhyc.org", 1916, 33.6054, -117.9097),
    ("Seattle Yacht Club", "US", None, "Seattle", "", "https://www.seattleyachtclub.org", 1892, 47.6455, -122.3109),
    ("Larchmont Yacht Club", "US", None, "Larchmont", "", "https://www.larchmontyc.org", 1880, 40.9245, -73.7455),
    ("Lauderdale Yacht Club", "US", None, "Fort Lauderdale", "1725 SE 12th Street", "https://www.lauderdaleyc.org", None, 26.1082, -80.1246),
    ("Southern Yacht Club", "US", None, "Nueva Orleans", "", "https://www.southernyachtclub.org", 1849, 30.0275, -90.1141),
    ("Royal Canadian Yacht Club", "CA", None, "Toronto", "Toronto Island", "https://rcyc.ca", 1852, 43.6232, -79.3690),
    ("Royal Nova Scotia Yacht Squadron", "CA", None, "Halifax", "2372 Purcells Cove Road", "https://www.rnsys.com", 1837, 44.6214, -63.5824),
    # Europa
    ("Real Club Náutico de Barcelona", "ES", "catalonia-barcelona", "Barcelona", "Moll d'Espanya", "https://www.rcnb.com", 1876, 41.3740, 2.1810),
    ("Real Club Náutico de Valencia", "ES", None, "Valencia", "", "https://www.rcnv.es", None, 39.4265, -0.3318),
    ("Real Club Náutico de Sanxenxo", "ES", None, "Sanxenxo", "", "https://www.rcnsanxenxo.com", None, 42.3980, -8.8070),
    ("Real Club Marítimo del Abra – Real Sporting Club", "ES", None, "Getxo", "", "https://www.rcmarsc.es", None, 43.3400, -3.0100),
    ("Real Club Náutico de Gran Canaria", "ES", None, "Las Palmas de Gran Canaria", "", "https://www.rcngc.com", 1908, 28.1334, -15.4261),
    ("Royal Ocean Racing Club", "GB", "isle-of-wight-cowes", "Cowes", "Castle Hill", "https://www.rorc.org", 1925, 50.7661, -1.3007),
    ("Royal Thames Yacht Club", "GB", None, "Londres", "60 Knightsbridge", "https://www.royalthames.com", 1775, 51.5024, -0.1592),
    ("Royal Southern Yacht Club", "GB", None, "Hamble", "", "https://www.royal-southern.co.uk", 1837, 50.8600, -1.3100),
    ("Société Nautique de Saint-Tropez", "FR", "french-riviera-saint-tropez", "Saint-Tropez", "Quai de l'Amiral Guépratte",
     "https://www.societe-nautique-saint-tropez.fr", 1862, 43.2700, 6.6337),
    ("Yacht Club de France", "FR", None, "París", "41 avenue Foch", "", 1867, 48.8720, 2.2830),
    ("Yacht Club Italiano", "IT", None, "Génova", "", "https://www.yachtclubitaliano.it", 1879, 44.4004, 8.9320),
    ("Reale Yacht Club Canottieri Savoia", "IT", None, "Nápoles", "Borgo Marinari", "https://www.ryccsavoia.it", 1893, 40.8285, 14.2475),
    ("Royal Malta Yacht Club", "MT", "valletta", "Ta' Xbiex", "", "https://rmyc.org", 1835, 35.8977, 14.4999),
    ("Kieler Yacht-Club", "DE", None, "Kiel", "Kiellinie 70", "https://www.kyc.de", 1887, 54.3398, 10.1560),
    ("Norddeutscher Regatta Verein", "DE", None, "Hamburgo", "Schöne Aussicht", "https://www.nrv.de", 1868, 53.5745, 10.0072),
    ("Kongelig Dansk Yachtklub", "DK", None, "Skovshoved (Copenhague)", "Skovshoved Havn", "https://www.kdy.dk", 1866, 55.7626, 12.5998),
    ("Kungliga Svenska Segelsällskapet (KSSS)", "SE", None, "Saltsjöbaden", "", "https://www.ksss.se", 1830, 59.2779, 18.3163),
    ("Clube Naval de Cascais", "PT", None, "Cascais", "", "", None, 38.6948, -9.4189),
    ("Hellenic Offshore Racing Club", "GR", None, "El Pireo", "", "https://horc.gr", None, 37.9406, 23.6618),
    # Oceanía, África y Asia
    ("Cruising Yacht Club of Australia", "AU", "sydney", "Sídney", "1 New Beach Road, Darling Point", "https://www.cyca.com.au", 1944, -33.8742, 151.2338),
    ("Royal Sydney Yacht Squadron", "AU", "sydney", "Sídney", "Kirribilli", "https://www.rsys.com.au", 1862, -33.8480, 151.2195),
    ("Royal Prince Alfred Yacht Club", "AU", "sydney", "Newport (Sídney)", "", "https://rpayc.com.au", 1867, -33.6567, 151.3053),
    ("Royal Perth Yacht Club", "AU", None, "Perth", "Crawley", "https://rpyc.com.au", 1865, -31.9842, 115.8248),
    ("Royal New Zealand Yacht Squadron", "NZ", "auckland", "Auckland", "Westhaven", "https://www.rnzys.org.nz", 1871, -36.8355, 174.7455),
    ("Royal Port Nicholson Yacht Club", "NZ", None, "Wellington", "Oriental Parade", "https://www.rpnyc.org.nz", None, -41.2908, 174.7879),
    ("Royal Cape Yacht Club", "ZA", "cape-town", "Ciudad del Cabo", "", "https://rcyc.co.za", 1905, -33.9194, 18.4434),
    ("Royal Hong Kong Yacht Club", "HK", None, "Hong Kong", "Kellett Island, Causeway Bay", "https://www.rhkyc.org.hk", 1849, 22.2844, 114.1825),
    ("Dubai Offshore Sailing Club", "AE", None, "Dubái", "Umm Suqeim", "https://www.dosc.ae", None, 25.1749, 55.2173),
]


class Command(BaseCommand):
    help = "Carga clubes de vela reales de distintos países (requiere seed_base)."

    @transaction.atomic
    def handle(self, *args, **options):
        countries = {c.iso_code: c for c in Country.objects.all()}
        missing = sorted({c[1] for c in CLUBS} - countries.keys())
        if missing:
            self.stderr.write(self.style.ERROR(f"Faltan países {missing}: corré primero `manage.py seed_base`."))
            return

        created = 0
        for name, iso, region_slug, city, address, website, founded, lat, lng in CLUBS:
            country = countries[iso]
            region = Region.objects.filter(country=country, slug=region_slug).first() if region_slug else None
            _, was_created = Club.objects.update_or_create(
                slug=slugify(name),
                defaults={
                    "name": name,
                    "country": country,
                    "region": region,
                    "city": city,
                    "address": address,
                    "website": website,
                    "founded_year": founded,
                    "latitude": lat,
                    "longitude": lng,
                },
            )
            created += was_created

        self.stdout.write(self.style.SUCCESS(f"{len(CLUBS)} clubes cargados ({created} nuevos)."))
