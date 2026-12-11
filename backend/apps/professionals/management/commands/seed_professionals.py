"""
Profesionales reales para probar el directorio (datos de fuentes públicas, noviembre de 2026).

Uso: python manage.py seed_professionals   (después de seed_base)
Se puede correr varias veces; actualiza en lugar de duplicar.

- Solo se cargaron datos confirmados en sus sitios o en guías náuticas (dirección, web, teléfono).
  Lo que no se pudo confirmar quedó vacío. Todos quedan como "sin confirmar" hasta que el equipo
  de MSAIL los valide con cada profesional.
- Coordenadas aproximadas. Sin fotos ni logos: se suben desde el panel.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.text import slugify

from apps.geo.models import Country, Region
from apps.professionals.models import Professional, Specialty

PROFESSIONALS = [
    {
        "name": "North Sails Palma",
        "specialties": ["sailmaking", "rigging"],
        "headline": "Velería y servicio de velas para veleros y superyates.",
        "country": "ES", "region": "balearic-islands-palma", "city": "Palma",
        "address": "Polígono Son Morro, Carrer Ca Na Melis 11, 07007 Palma",
        "service_area": "Mallorca y Baleares",
        "website": "https://northsails.com/pages/sailloft-palma-de-mallorca-spain",
        "lat": 39.5880, "lng": 2.6760,
        "description": "Taller de velas de North Sails en Palma, con oficina en el Muelle Viejo para recibir a los clientes.",
    },
    {
        "name": "Quantum Sails Annapolis",
        "specialties": ["sailmaking", "canvas"],
        "headline": "Velas nuevas, reparaciones, recortes y lonas.",
        "country": "US", "region": "maryland-annapolis", "city": "Annapolis",
        "address": "104 Severn Avenue, Annapolis, MD 21403",
        "service_area": "Annapolis y la bahía de Chesapeake",
        "phone": "+1 410 268 1161",
        "website": "https://www.quantumsails.com/en/lofts/quantum-annapolis",
        "lat": 38.9740, "lng": -76.4840,
        "description": "Velería en Eastport con servicio de reparación y retiro y entrega de velas en Annapolis y alrededores.",
    },
    {
        "name": "Spencer Rigging",
        "specialties": ["rigging"],
        "headline": "Rigging para veleros de regata, crucero y superyates.",
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes",
        "address": "Empire Buildings, St Mary's Road, Cowes",
        "service_area": "Isla de Wight y el Solent",
        "lat": 50.7600, "lng": -1.3010,
        "description": "Taller de rigging en Cowes. Hace inspecciones de jarcia fija y de labor, terminales y herrajes.",
    },
    {
        "name": "Richardsons Yacht Services",
        "specialties": ["boatyard", "composites", "mechanics"],
        "headline": "Astillero: construcción, reparaciones y refit.",
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Newport (Isla de Wight)",
        "address": "Island Harbour Marina, río Medina",
        "service_area": "Isla de Wight",
        "website": "https://richardsonsyacht.co.uk",
        "lat": 50.7140, "lng": -1.2780,
        "description": "Astillero y servicios de reparación y refit sobre el río Medina, con náutica (chandlery).",
    },
    {
        "name": "Oscar Salas · North Sails",
        "specialties": ["sailmaking"],
        "headline": "Representante de North Sails. Reparación de velas.",
        "country": "AR", "region": None, "city": "Mar del Plata",
        "service_area": "Mar del Plata",
        "phone": "+54 223 451 1451",
        "lat": -38.0410, "lng": -57.5340,
        "description": "Representante de North Sails en Mar del Plata, dedicado a la reparación de velas.",
    },
]

# ---- Ampliación de noviembre de 2026: velerías de los buscadores oficiales de Quantum Sails y UK Sailmakers
# (dirección, teléfono y ubicación publicados por cada marca) y talleres de OpenStreetMap con sitio web.
# Sin emails: los pedidos de presupuesto a profesionales no confirmados los reenvía el equipo de MSAIL.
QUANTUM = "https://www.quantumsails.com/en/lofts/"
UKSAIL = "https://www.uksailmakers.com/lofts/"
# nombre, especialidades, país, región, ciudad, dirección, teléfono, web, lat, lng, es representante (no taller propio)
LOFTS = [
    ("Quantum Sails Argentina", ["sailmaking"], "AR", "buenos-aires", "Pilar", "Saraví 850, Lote 20",
     "+54 9 11 5421 9803", QUANTUM + "Quantum-Sails-Argentina", -34.4425, -58.8448, False),
    ("Quantum Sails Uruguay", ["sailmaking"], "UY", None, "Montevideo", "Alejandro Chucarro 1168",
     "+598 99 878 918", QUANTUM + "Quantum-Sails-Uruguay", -34.9110, -56.1473, True),
    ("Quantum Sails Brasil", ["sailmaking"], "BR", None, "Porto Alegre", "Av. Juca Batista 3250, Bloco A, Ipanema",
     "+55 51 3266 0523", QUANTUM + "Quantum-Sails-South-America", -30.1530, -51.2009, False),
    ("Quantum Sails Chile", ["sailmaking"], "CL", None, "Santiago (Lo Barnechea)", "Av. La Dehesa 2472, Lo Barnechea",
     "+54 9 11 5421 9803", QUANTUM + "Chile", -33.3486, -70.5215, True),
    ("Quantum Sails Perú", ["sailmaking"], "PE", None, "Lima (Miraflores)", "Pedro Venturo 431, La Aurora, Miraflores",
     "+51 998 134 242", QUANTUM + "Quantum-Sails-Peru", -12.1223, -77.0145, True),
    ("Quantum Sails Chicago", ["sailmaking"], "US", None, "Chicago", "2323 S Michigan Ave",
     "+1 312 225 0801", QUANTUM + "Chicago", 41.8512, -87.6232, False),
    ("Quantum Sails Newport", ["sailmaking"], "US", "rhode-island-newport", "Portsmouth (Rhode Island)", "1170 East Main Road #4",
     "+1 401 849 7700", QUANTUM + "Newport", 41.5659, -71.2536, False),
    ("Quantum Sails San Diego", ["sailmaking"], "US", "california-san-diego", "San Diego", "2832 Cañon Street",
     "+1 619 226 2422", QUANTUM + "San-Diego", 32.7209, -117.2303, False),
    ("Quantum Sails Pacific", ["sailmaking"], "US", None, "Point Richmond (bahía de San Francisco)", "1230 Brickyard Cove Road #200",
     "+1 510 234 4334", QUANTUM + "Pacific", 37.9109, -122.3798, False),
    ("Quantum Sails New Orleans", ["sailmaking"], "US", None, "Nueva Orleans", "404 S. Roadway Drive",
     "+1 504 283 4058", QUANTUM + "New-Orleans", 30.0240, -90.1155, False),
    ("Quantum Sails Hamble", ["sailmaking"], "GB", None, "Hamble", "Hamble Yacht Services, Port Hamble",
     "+44 23 8078 3160", QUANTUM + "Hamble", 50.8632, -1.3138, False),
    ("Quantum Sails Palma", ["sailmaking"], "ES", "balearic-islands-palma", "Alaró (Mallorca)", "Avenida Constitución 71",
     "+34 971 518 370", QUANTUM + "Quantum-Sails-Alaro", 39.7030, 2.7940, False),
    ("Quantum Sails Spain", ["sailmaking"], "ES", "catalonia-barcelona", "Vilassar de Mar", "Avinguda Progrés 2",
     "+34 932 242 778", QUANTUM + "Spain", 41.5090, 2.3748, False),
    ("Quantum Sails France Méditerranée", ["sailmaking"], "FR", "french-riviera-saint-tropez", "Cogolin", "19 rue André-Marie Ampère",
     "+33 6 29 10 24 94", QUANTUM + "Quantum-Sails-France-Mediterranee", 43.2571, 6.5280, False),
    ("Quantum Sails Cagliari", ["sailmaking"], "IT", None, "Selargius (Cerdeña)", "Via Antonio Meucci 10",
     "+39 070 860 0313", QUANTUM + "Cagliari", 39.2626, 9.1769, False),
    ("Quantum Sails Copenhagen", ["sailmaking"], "DK", None, "Copenhague", "Uplandsgade 70",
     "+45 41 12 06 18", QUANTUM + "Copenhagen", 55.6691, 12.6148, False),
    ("Quantum Sails Flensburg", ["sailmaking"], "DE", None, "Wees (Flensburgo)", "Birklück 13",
     "+49 461 40 68 63 10", QUANTUM + "Germany", 54.8061, 9.5088, False),
    ("Quantum Sails Greece", ["sailmaking"], "GR", None, "Atenas (Moschato)", "Ilisou 227-229, Moschato",
     "+30 210 957 8760", QUANTUM + "Greece", 37.9566, 23.6924, False),
    ("Quantum Sails Hobart", ["sailmaking"], "AU", None, "Hobart (Sandy Bay)", "Derwent Sailing Squadron, 23 Marieville Esplanade",
     "+61 435 309 123", QUANTUM + "Hobart", -42.8986, 147.3315, False),
    ("Quantum Sails Melbourne", ["sailmaking"], "AU", None, "Mornington", "Factory 5, Quantum Way",
     "+61 3 5975 1119", QUANTUM + "Melbourne", -38.2337, 145.0576, False),
    ("Quantum Sails Hong Kong", ["sailmaking"], "HK", None, "Pui O (Lantau)", "Pui O Beach, South Lantau",
     "+852 6764 0818", QUANTUM + "China", 22.2399, 113.9766, False),
    ("Antigua Rigging Ltd", ["rigging", "sailmaking"], "AG", None, "Falmouth", "Rhodes Lane",
     "+1 268 562 1294", QUANTUM + "Antigua-Rigging-Ltd", 17.0227, -61.7757, True),
    ("UK Sailmakers Miami", ["sailmaking"], "US", "florida-miami", "Miami (Coconut Grove)", "2801 SW 31st Ave #2A",
     "+1 305 567 1773", UKSAIL + "miami/", 25.7389, -80.2437, False),
    ("UK Sailmakers San Francisco", ["sailmaking"], "US", None, "Alameda (bahía de San Francisco)", "2021 Alaska Packer Pl, Suite 17",
     "+1 510 523 3966", UKSAIL + "san-francisco/", 37.7781, -122.2550, False),
    ("UK Sailmakers Los Angeles", ["sailmaking"], "US", None, "Venice (Los Ángeles)", "1731 Abbot Kinney Blvd",
     "+1 310 822 1203", UKSAIL + "los-angeles/", 33.9889, -118.4620, False),
    ("UK Sailmakers Northeast", ["sailmaking"], "US", None, "Mamaroneck (Nueva York)", "161 E. Boston Post Rd",
     "+1 914 600 8800", UKSAIL + "northeast/", 40.9492, -73.7316, False),
    ("UK Sailmakers Hong Kong", ["sailmaking"], "HK", None, "Wong Chuk Hang", "19A Heung Wah Building, 12 Wong Chuk Hang Road",
     "+852 2775 7711", UKSAIL + "hong-kong/", 22.2491, 114.1672, False),
    ("UK Sailmakers Fremantle", ["sailmaking"], "AU", None, "Fremantle", "177 South Terrace",
     "+61 8 9336 2161", UKSAIL + "fremantle/", -32.0567, 115.7495, False),
]
PROFESSIONALS += [
    {
        "name": name, "specialties": specialties, "country": iso, "region": region, "city": city, "address": address,
        "phone": phone, "website": web, "lat": lat, "lng": lng,
        "headline": ("Representante autorizado de " if dealer else "Velería ")
        + ("Quantum Sails." if "quantumsails" in web else "UK Sailmakers.")
        + (" Rigging y velas." if "rigging" in specialties else " Velas nuevas, reparación y servicio."),
        "description": "Datos del buscador de velerías de la marca. Conviene confirmar horarios y servicios antes de ir.",
    }
    for name, specialties, iso, region, city, address, phone, web, lat, lng, dealer in LOFTS
]
PROFESSIONALS += [
    {
        "name": "A&F Sails",
        "specialties": ["sailmaking", "canvas"],
        "headline": "Reparación de velas, biminis, capotas y toldos.",
        "country": "AG", "region": None, "city": "English Harbour", "address": "Nelson's Dockyard",
        "website": "https://www.afsails.com", "lat": 17.0080, "lng": -61.7656,
        "description": "Velería y tapicería náutica en Nelson's Dockyard (Antigua), sede de las regatas de Antigua.",
    },
    {
        "name": "Incidence Sails",
        "specialties": ["sailmaking"],
        "headline": "Velería francesa de regata y crucero.",
        "country": "FR", "region": None, "city": "Brest", "address": "520 rue Alain Colas",
        "website": "https://www.incidence-sails.com", "lat": 48.3906, "lng": -4.4432,
        "description": "Velería con sede en el puerto de Brest (Bretaña).",
    },
]

# ---- Ampliación de diciembre de 2026: las especialidades de la maqueta de Servicios que no tenían a nadie
# (guardería de invierno, mecánica, electrónica, profesores de vela, traslados y buzos). Datos de la página de cada
# empresa (o de su ficha en una guía náutica cuando el sitio bloquea), sitio web solo si respondía.
PROFESSIONALS += [
    {
        "name": "Hinckley Yacht Services Portsmouth",
        "specialties": ["winter-storage", "boatyard", "mechanics", "electronics"],
        "headline": "Guardería cubierta y al aire libre, mecánica, electrónica y refit.",
        "country": "US", "region": "rhode-island-newport", "city": "Portsmouth (Rhode Island)",
        "address": "1 Little Harbor Landing, Portsmouth, RI 02871", "phone": "+1 401 683 7100",
        "service_area": "Newport y la bahía de Narragansett",
        "website": "https://www.hinckleyyachts.com/yacht-services/locations/portsmouth-ri/",
        "lat": 41.6150, "lng": -71.2670,
        "description": "Astillero de servicio de Hinckley: guardería invernal cubierta y calefaccionada, varada, mecánica y "
                       "repotenciación de motores, electrónica y navegación, pintura y carpintería.",
    },
    {
        "name": "Safe Harbor Newport Shipyard",
        "specialties": ["winter-storage", "boatyard", "mechanics", "rigging"],
        "headline": "Varada con travelifts de hasta 500 t, guardería, mecánica y rigging.",
        "country": "US", "region": "rhode-island-newport", "city": "Newport",
        "address": "1 Washington Street, Newport, RI 02840", "phone": "+1 401 846 6000",
        "website": "https://www.newportshipyard.com",
        "lat": 41.4925, "lng": -71.3195,
        "description": "Astillero y marina en el puerto de Newport: guardería de invierno, reparación de motores, taller "
                       "eléctrico, servicio de palos y jarcia, pintura y carpintería.",
    },
    {
        "name": "Sail Newport",
        "specialties": ["coaching"],
        "headline": "Centro público de vela: clases para todas las edades.",
        "country": "US", "region": "rhode-island-newport", "city": "Newport",
        "address": "72 Fort Adams Drive (Fort Adams State Park)", "phone": "+1 401 849 8385",
        "website": "https://sailnewport.org",
        "lat": 41.4797, "lng": -71.3381,
        "description": "Centro público de vela en Fort Adams: clases para chicos y adultos, alquiler de barcos y regatas.",
    },
    {
        "name": "UKSA (UK Sailing Academy)",
        "specialties": ["coaching"],
        "headline": "Escuela de vela y formación náutica RYA y MCA en Cowes.",
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes",
        "address": "Arctic Road, West Cowes, PO31 7PQ", "phone": "+44 1983 294941",
        "website": "https://www.uksa.org",
        "lat": 50.7580, "lng": -1.3000,
        "description": "Cursos de vela ligera y crucero, titulaciones RYA y MCA, mecánica diésel y carreras en superyates.",
    },
    {
        "name": "E-Touch Navcom",
        "specialties": ["electronics"],
        "headline": "Electrónica de navegación y comunicaciones para yates.",
        "country": "ES", "region": "balearic-islands-palma", "city": "Palma",
        "address": "Edificio Global (STP), Muelle Viejo, 07012 Palma", "phone": "+34 607 768 363",
        "website": "https://e-touch.squarespace.com/e-touch-navcom",
        "lat": 39.5640, "lng": 2.6370,
        "description": "Radares, sistemas de navegación y comunicaciones: instalación, puentes completos y puesta en marcha.",
    },
    {
        "name": "Ocean Diving Mallorca",
        "specialties": ["diving"],
        "headline": "Buzos profesionales: limpieza de casco y hélice, inspecciones y fondeos.",
        "country": "ES", "region": "balearic-islands-palma", "city": "Palma",
        "address": "C/ Ferran Alzamora 92b, 07611 Palma", "phone": "+34 639 62 92 11",
        "website": "https://www.oceandiving-spain.com",
        "lat": 39.5350, "lng": 2.7350,
        "description": "Trabajos subacuáticos con servicio de urgencias las 24 horas: limpieza de casco y hélice, "
                       "inspecciones, salvamento, remolque e instalación de fondeos.",
    },
    {
        "name": "Professional Yacht Deliveries",
        "specialties": ["delivery"],
        "headline": "Traslados de veleros y yates a vela y motor en todo el mundo.",
        "country": "GB", "region": None, "city": "Heswall (Wirral)", "phone": "+44 151 342 1001",
        "service_area": "Todo el mundo", "website": "https://www.pydww.com",
        "lat": 53.3280, "lng": -3.0980,
        "description": "Desde 1995, unos 200 barcos trasladados por año con patrones y tripulación profesionales.",
    },
    {
        "name": "Halcyon Yachts",
        "specialties": ["delivery"],
        "headline": "Traslado de veleros y yates con patrones Yachtmaster Ocean.",
        "country": "GB", "region": None, "city": "Penryn (Cornualles)",
        "address": "42 Woodland Avenue, Penryn, TR10 8PG", "phone": "+44 1872 858052",
        "service_area": "Reino Unido, Europa y travesías oceánicas", "website": "https://halcyonyachts.com",
        "lat": 50.1690, "lng": -5.1070,
        "description": "Traslados nacionales e internacionales de barcos a vela y motor, con seguimiento satelital.",
    },
]


class Command(BaseCommand):
    help = "Carga profesionales reales para el directorio (requiere seed_base)."

    @transaction.atomic
    def handle(self, *args, **options):
        countries = {c.iso_code: c for c in Country.objects.all()}
        missing = sorted({p["country"] for p in PROFESSIONALS} - countries.keys())
        if missing:
            self.stderr.write(self.style.ERROR(f"Faltan países {missing}: corré primero `manage.py seed_base`."))
            return
        specialties = {s.slug: s for s in Specialty.objects.all()}
        created = 0
        for data in PROFESSIONALS:
            country = countries[data["country"]]
            professional, was_created = Professional.objects.update_or_create(
                slug=slugify(data["name"]),
                defaults={
                    "name": data["name"],
                    "headline": data["headline"],
                    "description": data["description"],
                    "country": country,
                    "region": Region.objects.filter(country=country, slug=data["region"]).first() if data["region"] else None,
                    "city": data["city"],
                    "address": data.get("address", ""),
                    "service_area": data.get("service_area", ""),
                    "phone": data.get("phone", ""),
                    "website": data.get("website", ""),
                    "latitude": data["lat"],
                    "longitude": data["lng"],
                    "verified": False,
                },
            )
            professional.specialties.set([specialties[s] for s in data["specialties"] if s in specialties])
            created += was_created
        self.stdout.write(self.style.SUCCESS(f"{len(PROFESSIONALS)} profesionales cargados ({created} nuevos)."))
