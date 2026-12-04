"""
Carga regatas reales para probar el calendario (fechas verificadas en noviembre de 2026).

Uso: python manage.py seed_events   (después de seed_base y seed_clubs)
Se puede correr varias veces; actualiza en lugar de duplicar.

- Fechas de fuentes oficiales o de prensa especializada. Si solo se conoce la largada
  (regatas oceánicas), end_date queda vacío.
- Las coordenadas son aproximadas (zona de la sede).
- Resultados: solo los ganadores confirmados por la prensa (quedan marcados como parciales).
  Si la regata tiene resultados en el seed, al volver a correrlo se reemplazan.
"""

from datetime import date

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.text import slugify

from apps.events.models import DocumentKind, Event, EventCategory, EventDocument, EventResult, EventType
from apps.geo.models import Country, Region
from apps.sailing.models import BoatClass, Club

OLYMPIC = ["ilca-7", "ilca-6", "470", "49er", "49erfx", "nacra-17", "iqfoil", "formula-kite"]

EVENTS = [
    # ---------- Próximas
    {
        "name": "Rolex Sydney Hobart Yacht Race 2026",
        "type": EventType.OFFSHORE, "start": date(2026, 12, 26), "end": None,
        "country": "AU", "region": "sydney", "city": "Sídney", "venue": "Sydney Harbour (largada en Nielsen Park)",
        "lat": -33.8510, "lng": 151.2680, "club": "cruising-yacht-club-of-australia",
        "classes": ["irc"], "website": "https://rolexsydneyhobart.com",
        "categories": [("Primero en llegar (line honours)", None), ("IRC General · Tattersall Cup", "irc")],
        "description": "81ª edición. 628 millas náuticas de Sídney a Hobart (Tasmania). Largada el 26 de diciembre a las 13:00.",
    },
    {
        "name": "Bacardi Cup 2027 (100ª edición)",
        "type": EventType.ONE_DESIGN, "start": date(2027, 3, 7), "end": date(2027, 3, 13),
        "country": "US", "region": "florida-miami", "city": "Miami", "venue": "Biscayne Bay, Coconut Grove",
        "lat": 25.7303, "lng": -80.2338, "club": "coral-reef-yacht-club",
        "classes": ["star"], "website": "https://bacardicup.com",
        "categories": [("Star", "star")],
        "description": "Edición número 100 de la regata, con sedes en Coral Reef Yacht Club, Biscayne Bay Yacht Club, "
                       "Shake-A-Leg Miami y el US Sailing Center.",
    },
    {
        "name": "Trofeo Princesa Sofía 2027",
        "type": EventType.OLYMPIC, "start": date(2027, 3, 26), "end": date(2027, 4, 3),
        "country": "ES", "region": "balearic-islands-palma", "city": "Palma", "venue": "Bahía de Palma",
        "lat": 39.5550, "lng": 2.6250, "organizer": "Fundación Bahía Activa",
        "classes": OLYMPIC,
        "categories": [(name, slug) for name, slug in [
            ("ILCA 7", "ilca-7"), ("ILCA 6", "ilca-6"), ("470", "470"), ("49er", "49er"), ("49erFX", "49erfx"),
            ("Nacra 17", "nacra-17"), ("iQFOiL", "iqfoil"), ("Formula Kite", "formula-kite"),
        ]],
        "description": "56ª edición, regata de clases olímpicas. Fechas provisorias: confirmar con la organización.",
    },
    {
        "name": "Bacardi Invitational Regatta 2027",
        "type": EventType.ONE_DESIGN, "start": date(2027, 4, 1), "end": date(2027, 4, 3),
        "country": "US", "region": "florida-miami", "city": "Miami", "venue": "Biscayne Bay, Coconut Grove",
        "lat": 25.7303, "lng": -80.2338, "club": "coral-reef-yacht-club",
        "classes": ["j70", "snipe"], "website": "https://bacardiinvitational.com",
        "categories": [("J/70 · Midwinter Championship", "j70"), ("Snipe", "snipe"), ("Melges 24", None), ("VX One", None)],
        "description": "Para la clase J/70 también es el Midwinter Championship. Compiten además Melges 24 y VX One.",
    },
    {
        "name": "Rolex Fastnet Race 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 7, 24), "end": None,
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes", "venue": "Largada en Cowes, llegada en Cherbourg",
        "lat": 50.7666, "lng": -1.3012, "club": "royal-ocean-racing-club",
        "classes": ["irc"],
        "description": "Parte del Admiral's Cup 2027. Llegada en Cherbourg-en-Cotentin (Francia).",
    },
    # ---------- Ya disputadas (2026)
    {
        "name": "Regata Buenos Aires – Río de Janeiro 2026",
        "type": EventType.OFFSHORE, "start": date(2026, 2, 14), "end": None,
        "country": "AR", "region": "buenos-aires", "city": "Buenos Aires", "venue": "Largada en Buenos Aires, llegada en Río de Janeiro",
        "lat": -34.5933, "lng": -58.3698, "club": "yacht-club-argentino",
        "classes": ["orc"],
        "description": "XXVIII edición, organizada por el Yacht Club Argentino y el Iate Clube do Rio de Janeiro.",
        "documents": [
            ("Aviso de regata", DocumentKind.NOTICE_OF_RACE,
             "https://www.icrj.com.br/velaicrj/images/aviso_regata/2026/02_fev/BA-Rio-2026_AR_red.pdf"),
        ],
    },
    {
        "name": "Semana Internacional de Vela de Ilhabela 2026",
        "type": EventType.INSHORE, "start": date(2026, 7, 24), "end": date(2026, 8, 1),
        "country": "BR", "region": None, "city": "Ilhabela", "venue": "Canal de São Sebastião",
        "lat": -23.7780, "lng": -45.3580, "club": "yacht-club-de-ilhabela",
        "classes": ["orc"],
        "description": "53ª edición, la regata de cruceros más grande de Sudamérica.",
    },
    {
        "name": "44ª Copa del Rey MAPFRE",
        "type": EventType.INSHORE, "start": date(2026, 8, 1), "end": date(2026, 8, 8),
        "country": "ES", "region": "balearic-islands-palma", "city": "Palma", "venue": "Bahía de Palma",
        "lat": 39.5550, "lng": 2.6250, "club": "real-club-nautico-de-palma",
        "classes": ["orc"],
        "categories": [("ABANCA ORC 0", "orc"), ("ORC A", "orc"), ("Uber ORC B", "orc"), ("Azulmarino ORC C", "orc"), ("ClubSwan 42", None)],
        "results": [
            # (categoría, puesto, barco, timonel / armador, país, nota)
            ("ABANCA ORC 0", 1, "Vudu", "", "", ""),
            ("ORC A", 1, "Nola", "Taavet Hinrikus (armador), Margus Uudam (timón)", "", "Campeón general ORC en tiempo corregido"),
            ("Uber ORC B", 1, "Teatro del Soho San Miguel", "", "ES", ""),
            ("Azulmarino ORC C", 1, "Niramo", "", "", ""),
            ("ClubSwan 42", 1, "Nadir", "", "", ""),
        ],
        "description": "Más de 100 barcos inscriptos. El rey Felipe VI entregó los trofeos en La Almudaina.",
    },
    {
        "name": "51ª Regata Off Valparaíso",
        "type": EventType.OFFSHORE, "start": date(2026, 10, 16), "end": date(2026, 10, 18),
        "country": "CL", "region": "valparaiso-papudo", "city": "Valparaíso y Viña del Mar", "venue": "Yacht Club de Chile, Recreo",
        "lat": -33.0280, "lng": -71.5770, "organizer": "Escuela Naval Arturo Prat",
        "classes": ["irc"],
        "categories": [("IRC Regata", "irc"), ("IRC Crucero 1", "irc"), ("IRC Crucero 2", "irc"), ("IRC Clásicos", "irc")],
        "results": [
            ("IRC Regata", 1, "Tensacon", "Ricardo Ramírez", "CL", ""),
            ("IRC Crucero 1", 1, "Rigel", "Claudio Stuardo", "CL", ""),
            ("IRC Crucero 2", 1, "Raiatea", "Antonio Manterola", "CL", ""),
        ],
        "description": "Parte del Campeonato Nacional Oceánico 2026-2027. Compitieron 51 embarcaciones.",
    },
    {
        "name": "Rolex Middle Sea Race 2026",
        "type": EventType.OFFSHORE, "start": date(2026, 10, 17), "end": date(2026, 10, 24),
        "country": "MT", "region": "valletta", "city": "La Valeta", "venue": "Grand Harbour",
        "lat": 35.8930, "lng": 14.5180, "organizer": "Royal Malta Yacht Club y RORC",
        "classes": ["irc", "orc", "class40"], "website": "https://www.rolexmiddlesearace.com",
        "categories": [
            ("IRC", "irc"), ("Primero en llegar (line honours)", None), ("ORC", "orc"), ("Class40", "class40"), ("Doble mano", None),
        ],
        "results": [
            ("IRC", 1, "Django 7x", "", "", "Ganador absoluto: Rolex Middle Sea Race Trophy"),
            ("Primero en llegar (line honours)", 1, "Black Jack 100", "Remon Vos (armador), Tristan Le Brun (skipper)", "", "Primer monocasco en llegar a Malta"),
        ],
        "documents": [
            ("Notice of Race (Class40)", DocumentKind.NOTICE_OF_RACE,
             "https://www.class40.com/media/pages/courses/saison-2026/middle-sea-race-2026/b7430c81d8-1782980888/notice-of-race.pdf"),
        ],
        "description": "47ª edición. 606 millas náuticas alrededor de Sicilia. El plazo para terminar vence el 24 de octubre.",
    },
    # ---------- Ampliación de noviembre de 2026 (fechas de los organizadores o de la prensa especializada)
    # Ya disputadas
    {
        "name": "Copa Rolex Circuito Atlántico Sur 2026",
        "type": EventType.OFFSHORE, "start": date(2026, 1, 24), "end": date(2026, 1, 30),
        "country": "UY", "region": None, "city": "Punta del Este", "venue": "Regata Buenos Aires – Punta del Este y bahía de Punta del Este",
        "lat": -34.9643, "lng": -54.9500, "club": "yacht-club-punta-del-este",
        "classes": ["orc"], "website": "https://rcas.org.ar",
        "categories": [("ORC 1", "orc")],
        "results": [
            ("ORC 1", 1, "Crioula", "Eduardo Plass", "BR", "TP52. Ganó también la Cinta Azul de la Buenos Aires – Punta del Este"),
        ],
        "description": "Coorganizada por el Yacht Club Argentino y el Yacht Club Punta del Este, con unos 50 barcos. "
                       "Abrió con la regata Buenos Aires – Punta del Este, a 75 años de su primera edición (1951).",
    },
    {
        "name": "MEXORC 2026",
        "type": EventType.INSHORE, "start": date(2026, 3, 7), "end": date(2026, 3, 11),
        "country": "MX", "region": None, "city": "Puerto Vallarta", "venue": "Marina Vallarta, bahía de Banderas",
        "lat": 20.6650, "lng": -105.2530, "organizer": "MEXORC",
        "classes": [], "website": "https://www.mexorc.com.mx",
        "description": "Regata de barcos grandes en la bahía de Banderas (México), con base en Marina Vallarta.",
    },
    {
        "name": "37ª Refeno – Regata Internacional Recife – Fernando de Noronha",
        "type": EventType.OFFSHORE, "start": date(2026, 9, 19), "end": None,
        "country": "BR", "region": None, "city": "Recife", "venue": "Largada en el Marco Zero de Recife, llegada en Fernando de Noronha",
        "lat": -8.0630, "lng": -34.8710, "club": "cabanga-iate-clube-de-pernambuco",
        "classes": [], "website": "https://www.refeno.com.br",
        "documents": [
            ("Aviso de regata", DocumentKind.NOTICE_OF_RACE,
             "https://cabanga.com.br/wp-content/uploads/2026/02/Aviso-de-Regata-37a-Regata-Internacional-Recife-Fernando-de-Noronha-Refeno-2026.pdf"),
        ],
        "description": "Unas 300 millas de Recife al archipiélago de Fernando de Noronha. La edición 2026 reunió 94 barcos y unos 700 navegantes.",
    },
    {
        "name": "Regata Interclubes 2026 (Campeonato Nacional Oceánico)",
        "type": EventType.OFFSHORE, "start": date(2026, 11, 21), "end": date(2026, 11, 22),
        "country": "CL", "region": "valparaiso-papudo", "city": "Algarrobo", "venue": "Cofradía Náutica del Pacífico Austral",
        "lat": -33.3612, "lng": -71.6859, "club": "cofradia-nautica-del-pacifico-austral",
        "classes": ["irc"],
        "description": "Fecha del Campeonato Nacional de Veleros Oceánicos 2026-2027 de Chile, después de la Regata Off Valparaíso.",
    },
    # Próximas
    {
        "name": "Campeonato Mundial de Vela 2027 · Fortaleza",
        "type": EventType.OLYMPIC, "start": date(2027, 1, 15), "end": date(2027, 1, 23),
        "country": "BR", "region": None, "city": "Fortaleza", "venue": "Praia de Iracema",
        "lat": -3.7200, "lng": -38.5100, "organizer": "World Sailing", "level": "world",
        "classes": ["ilca-7", "ilca-6", "iqfoil", "formula-kite"], "website": "https://www.sailing.org",
        "categories": [("ILCA 7", "ilca-7"), ("ILCA 6", "ilca-6"), ("iQFOiL", "iqfoil"), ("Formula Kite", "formula-kite")],
        "description": "Primera parte del Mundial de clases olímpicas 2027: las clases individuales (tabla, kite y vela ligera) "
                       "y la vela paralímpica. La segunda parte es en Gdynia (Polonia) en julio.",
    },
    {
        "name": "The Southernmost Regatta 2027",
        "type": EventType.INSHORE, "start": date(2027, 1, 18), "end": date(2027, 1, 22),
        "country": "US", "region": None, "city": "Key West", "venue": "Key West (Florida)",
        "lat": 24.5550, "lng": -81.8000, "organizer": "The Southernmost Regatta",
        "classes": [], "website": "https://www.thesouthernmostregatta.com",
        "description": "La semana de regatas de enero en Key West. Fechas del aviso de regata 2027.",
    },
    {
        "name": "RORC Caribbean 600 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 2, 22), "end": None,
        "country": "AG", "region": None, "city": "English Harbour", "venue": "Largada frente a Fort Charlotte (Antigua)",
        "lat": 17.0000, "lng": -61.7600, "club": "royal-ocean-racing-club",
        "classes": ["irc", "class40"], "website": "https://caribbean600.rorc.org",
        "description": "18ª edición. 600 millas alrededor de 11 islas del Caribe, con largada y llegada en Antigua. "
                       "Abre el nuevo Class40 Owners' Trophy.",
    },
    {
        "name": "Antigua Racing Cup 2027",
        "type": EventType.INSHORE, "start": date(2027, 3, 17), "end": date(2027, 3, 21),
        "country": "AG", "region": None, "city": "English Harbour", "venue": "Antigua",
        "lat": 17.0000, "lng": -61.7600, "organizer": "Antigua Racing Cup",
        "classes": [], "website": "https://antiguaracingcup.com",
        "description": "Regata de Antigua para barcos de competición, un mes antes de la Antigua Sailing Week.",
    },
    {
        "name": "Antigua Sailing Week 2027",
        "type": EventType.INSHORE, "start": date(2027, 4, 21), "end": date(2027, 4, 25),
        "country": "AG", "region": None, "city": "English Harbour", "venue": "Falmouth y English Harbour",
        "lat": 17.0050, "lng": -61.7700, "organizer": "Antigua Sailing Week",
        "classes": [], "website": "https://sailingweek.com",
        "description": "Una de las regatas más tradicionales del Caribe.",
    },
    {
        "name": "Louis Vuitton Cup 2027",
        "type": EventType.INSHORE, "start": date(2027, 6, 16), "end": date(2027, 7, 4),
        "country": "IT", "region": None, "city": "Nápoles", "venue": "Golfo de Nápoles",
        "lat": 40.8300, "lng": 14.2300, "organizer": "America's Cup Events", "level": "world", "counts": False,
        "classes": ["ac75"], "website": "https://www.americascup.com",
        "description": "La serie de desafiantes de la 38ª America's Cup: el ganador enfrenta a Emirates Team New Zealand. "
                       "Hay una etapa previa el 22 y 23 de mayo (provisoria).",
    },
    {
        "name": "38ª America's Cup · Match",
        "type": EventType.INSHORE, "start": date(2027, 7, 10), "end": date(2027, 7, 18),
        "country": "IT", "region": None, "city": "Nápoles", "venue": "Golfo de Nápoles",
        "lat": 40.8300, "lng": 14.2300, "organizer": "America's Cup Events", "level": "world", "counts": False,
        "classes": ["ac75"], "website": "https://www.americascup.com",
        "description": "Primera vez que la America's Cup se disputa en Italia. Defiende Emirates Team New Zealand; "
                       "las dos primeras regatas son el sábado 10 de julio y el cierre depende de los resultados.",
    },
    {
        "name": "Kieler Woche 2027",
        "type": EventType.INSHORE, "start": date(2027, 6, 19), "end": date(2027, 6, 27),
        "country": "DE", "region": None, "city": "Kiel", "venue": "Kiel-Schilksee y fiordo de Kiel",
        "lat": 54.4300, "lng": 10.1900, "club": "kieler-yacht-club",
        "classes": [], "website": "https://www.kieler-woche.de",
        "description": "La semana de vela más grande del mundo, con clases olímpicas, internacionales y oceánicas.",
    },
    {
        "name": "Campeonato Mundial de Optimist 2027",
        "type": EventType.YOUTH, "start": date(2027, 6, 24), "end": date(2027, 7, 4),
        "country": "ES", "region": None, "city": "Lanzarote", "venue": "Lanzarote (Islas Canarias)",
        "lat": 28.9600, "lng": -13.5500, "organizer": "IODA (International Optimist Dinghy Association)", "level": "world",
        "classes": ["optimist"], "website": "https://www.optiworld.org",
        "categories": [("Optimist", "optimist")],
        "description": "Fechas y sede según el listado de campeonatos de la IODA: confirmar con la organización.",
    },
    {
        "name": "Transpac 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 7, 6), "end": None,
        "country": "US", "region": None, "city": "Los Ángeles", "venue": "Largada en Point Fermin, llegada en Diamond Head (Honolulu)",
        "lat": 33.7050, "lng": -118.2930, "organizer": "Transpacific Yacht Club",
        "classes": [], "website": "https://transpacyc.com",
        "description": "2.225 millas de Los Ángeles a Honolulu. Tres largadas escalonadas: 6, 8 y 10 de julio.",
    },
    {
        "name": "Admiral's Cup 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 7, 13), "end": date(2027, 7, 28),
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes", "venue": "Cowes Yacht Haven y el Solent",
        "lat": 50.7625, "lng": -1.2972, "club": "royal-ocean-racing-club", "level": "world",
        "classes": ["irc"], "website": "https://admiralscup.rorc.org",
        "description": "25ª edición, por equipos de países. Incluye una regata oceánica corta, regatas costeras en el Solent "
                       "y la Rolex Fastnet Race hasta Cherbourg.",
    },
    {
        "name": "Chicago Yacht Club Race to Mackinac 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 7, 16), "end": None,
        "country": "US", "region": None, "city": "Chicago", "venue": "Largada en Chicago, llegada en la isla Mackinac (lago Michigan)",
        "lat": 41.8810, "lng": -87.6100, "club": "chicago-yacht-club",
        "classes": [], "website": "https://www.cycracetomackinac.com",
        "description": "118ª edición, unas 289 millas por el lago Michigan. Largadas el 16 y 17 de julio.",
    },
    {
        "name": "Campeonato Mundial de Vela 2027 · Gdynia",
        "type": EventType.OLYMPIC, "start": date(2027, 7, 22), "end": date(2027, 8, 1),
        "country": "PL", "region": None, "city": "Gdynia", "venue": "Bahía de Gdańsk",
        "lat": 54.5200, "lng": 18.5500, "organizer": "World Sailing", "level": "world",
        "classes": ["49er", "49erfx", "470", "nacra-17"], "website": "https://www.sailing.org",
        "categories": [("49er", "49er"), ("49erFX", "49erfx"), ("470 mixto", "470"), ("Nacra 17", "nacra-17")],
        "description": "Segunda parte del Mundial de clases olímpicas 2027: las clases de dos tripulantes.",
    },
    {
        "name": "Cowes Week 2027",
        "type": EventType.INSHORE, "start": date(2027, 7, 31), "end": date(2027, 8, 6),
        "country": "GB", "region": "isle-of-wight-cowes", "city": "Cowes", "venue": "El Solent",
        "lat": 50.7660, "lng": -1.3000, "organizer": "Cowes Week Ltd",
        "classes": [], "website": "https://www.cowesweek.co.uk",
        "description": "Una de las regatas más antiguas del mundo, con cientos de barcos en el Solent.",
    },
    {
        "name": "Les Voiles de Saint-Tropez 2027",
        "type": EventType.INSHORE, "start": date(2027, 9, 25), "end": date(2027, 10, 3),
        "country": "FR", "region": "french-riviera-saint-tropez", "city": "Saint-Tropez", "venue": "Golfo de Saint-Tropez",
        "lat": 43.2720, "lng": 6.6400, "club": "societe-nautique-de-saint-tropez",
        "classes": [], "website": "https://www.lesvoilesdesaint-tropez.fr",
        "description": "Clásicos y modernos en el cierre de la temporada del Mediterráneo.",
    },
    {
        "name": "Rolex Middle Sea Race 2027",
        "type": EventType.OFFSHORE, "start": date(2027, 10, 16), "end": None,
        "country": "MT", "region": "valletta", "city": "La Valeta", "venue": "Grand Harbour",
        "lat": 35.8930, "lng": 14.5180, "club": "royal-malta-yacht-club",
        "classes": ["irc", "orc", "class40"], "website": "https://www.rolexmiddlesearace.com",
        "description": "48ª edición, 606 millas alrededor de Sicilia. Fecha de largada provisoria: confirmar con el Royal Malta Yacht Club.",
    },
]

# Circuito SailGP 2027 (calendario preliminar publicado por SailGP; Perth y la final todavía sin fecha).
# Son regatas por equipos: no suman para el ranking.
# Seguimiento oficial de la flota (botón «TRACKING»), solo los confirmados en el sitio de cada regata o en YB Races:
# - Middle Sea 2026: la repetición en YB (yb.tl/rmsr2026, «Rolex Middle Sea Race 2026» en los datos de YB).
# - Sydney Hobart, Caribbean 600, Fastnet, Mackinac y Middle Sea 2027: la página de seguimiento de cada organizador.
TRACKING = {
    "Rolex Middle Sea Race 2026": "https://yb.tl/rmsr2026",
    "Rolex Sydney Hobart Yacht Race 2026": "https://rolexsydneyhobart.com/race/2026/tracker",
    "RORC Caribbean 600 2027": "https://caribbean600.rorc.org/tracking",
    "Rolex Fastnet Race 2027": "https://rolexfastnetrace.com/en/tracking",
    "Chicago Yacht Club Race to Mackinac 2027": "https://www.cycracetomackinac.com/how-to-follow",
    "Rolex Middle Sea Race 2027": "https://www.rolexmiddlesearace.com/following-the-race/",
}

SAILGP_2027 = [
    # ciudad, país, región, sede, lat, lng, inicio, fin
    ("Hong Kong", "HK", None, "Victoria Harbour", 22.2900, 114.1700, date(2027, 1, 23), date(2027, 1, 24)),
    ("San Francisco", "US", None, "Bahía de San Francisco", 37.8100, -122.4300, date(2027, 4, 3), date(2027, 4, 4)),
    ("Bermudas", "BM", None, "Great Sound", 32.2900, -64.8200, date(2027, 5, 1), date(2027, 5, 2)),
    ("Halifax", "CA", None, "Puerto de Halifax", 44.6450, -63.5650, date(2027, 5, 15), date(2027, 5, 16)),
    ("Nueva York", "US", None, "Puerto de Nueva York", 40.7000, -74.0200, date(2027, 6, 5), date(2027, 6, 6)),
    ("Portsmouth", "GB", None, "El Solent", 50.7800, -1.1000, date(2027, 7, 24), date(2027, 7, 25)),
    ("Sassnitz", "DE", None, "Isla de Rügen", 54.5150, 13.6400, date(2027, 8, 14), date(2027, 8, 15)),
    ("Roma", "IT", None, "Sede a confirmar", 41.7300, 12.2800, date(2027, 9, 11), date(2027, 9, 12)),
    ("Río de Janeiro", "BR", "rio-de-janeiro", "Bahía de Guanabara", -22.9200, -43.1600, date(2027, 10, 9), date(2027, 10, 10)),
    ("Dubái", "AE", None, "Dubai Harbour", 25.0950, 55.1400, date(2027, 11, 20), date(2027, 11, 21)),
]
EVENTS += [
    {
        "name": f"SailGP {city} 2027",
        "type": EventType.MULTIHULL, "start": start, "end": end,
        "country": iso, "region": region, "city": city, "venue": venue, "lat": lat, "lng": lng,
        "organizer": "SailGP", "level": "world", "counts": False,
        "classes": [], "website": "https://sailgp.com",
        "description": "Fecha del circuito SailGP 2027 con catamaranes F50 voladores. Calendario preliminar: puede cambiar.",
    }
    for city, iso, region, venue, lat, lng, start, end in SAILGP_2027
]


class Command(BaseCommand):
    help = "Carga regatas reales para el calendario (requiere seed_base; seed_clubs para vincular clubes)."

    @transaction.atomic
    def handle(self, *args, **options):
        countries = {c.iso_code: c for c in Country.objects.all()}
        missing = sorted({e["country"] for e in EVENTS} - countries.keys())
        if missing:
            self.stderr.write(self.style.ERROR(f"Faltan países {missing}: corré primero `manage.py seed_base`."))
            return
        classes = {c.slug: c for c in BoatClass.objects.all()}

        created = 0
        for data in EVENTS:
            country = countries[data["country"]]
            club = Club.objects.filter(slug=data.get("club")).first() if data.get("club") else None
            region = Region.objects.filter(country=country, slug=data["region"]).first() if data["region"] else None
            # Nivel y «suma para el ranking» solo si el seed los indica: así no se pisan cambios hechos en el panel.
            extra = {}
            if "level" in data:
                extra["ranking_level"] = data["level"]
            if "counts" in data:
                extra["counts_for_ranking"] = data["counts"]
            # El tracking solo se carga si está en la lista: no se borra el que el equipo pegó en el panel.
            if data["name"] in TRACKING:
                extra["live_tracking_url"] = TRACKING[data["name"]]
            event, was_created = Event.objects.update_or_create(
                slug=slugify(data["name"]),
                defaults={
                    **extra,
                    "name": data["name"],
                    "event_type": data["type"],
                    "start_date": data["start"],
                    "end_date": data["end"],
                    "country": country,
                    "region": region,
                    "city": data["city"],
                    "venue": data["venue"],
                    "latitude": data["lat"],
                    "longitude": data["lng"],
                    "organizer_club": club,
                    # Si el club todavía no está cargado, queda su nombre como organizador.
                    "organizer_name": "" if club else data.get("organizer", data.get("club", "").replace("-", " ").title()),
                    "description": data["description"],
                    "website": data.get("website", ""),
                },
            )
            event.boat_classes.set([classes[s] for s in data["classes"] if s in classes])
            # Documentos de ejemplo: solo links a PDFs publicados por los organizadores (no se borran los subidos al panel).
            for i, (title, kind, url) in enumerate(data.get("documents", [])):
                EventDocument.objects.update_or_create(event=event, url=url, defaults={"title": title, "kind": kind, "order": i})
            # Las categorías se actualizan por nombre: no se pierden los resultados cargados desde el panel.
            categories = {}
            for i, (name, slug) in enumerate(data.get("categories", [])):
                categories[name], _ = EventCategory.objects.update_or_create(
                    event=event, name=name, defaults={"boat_class": classes.get(slug) if slug else None, "order": i}
                )
            if "results" in data:
                event.results.all().delete()
                EventResult.objects.bulk_create(
                    EventResult(
                        event=event, category=categories[cat], position=pos, boat_name=boat,
                        skipper=skipper, country=countries.get(iso), notes=note,
                    )
                    for cat, pos, boat, skipper, iso, note in data["results"]
                )
                event.results_partial = True
                event.save(update_fields=["results_partial"])
            created += was_created

        self.stdout.write(self.style.SUCCESS(f"{len(EVENTS)} regatas cargadas ({created} nuevas)."))
