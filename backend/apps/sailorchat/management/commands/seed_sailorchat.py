"""
Contenido inicial de Sailor Chat, todo real y con su fuente (revisado en diciembre de 2026):
- En vivo: el calendario oficial 2027 de SailGP (sailgp.com/general/2027/calendar) y el Match de la 38ª America's Cup
  en Nápoles (desde el 10 de julio de 2027).
- Videos: de los canales oficiales de YouTube de SailGP, World Sailing TV y la America's Cup.
- Podcasts: episodios recientes de On the Wind (59º North), The Sailing Podcast (Yachting World / Yachting Monthly),
  TomaBudaPR Sailing Podcast (Puerto Rico) y Tripulante18 – La Radio Náutica (España), con el link de Apple Podcasts.

Uso: python manage.py seed_sailorchat   (se puede correr varias veces: actualiza por link, no duplica)
"""

from datetime import date

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.sailorchat.models import Episode, EpisodeKind

SAILGP_WATCH = "https://sailgp.com/general/how-to-watch"
SAILGP_CALENDAR = "https://sailgp.com/general/2027/calendar/"

# (ciudad, empieza, termina, página del evento)
SAILGP_2027 = [
    ("Hong Kong", date(2027, 1, 23), date(2027, 1, 24), "https://sailgp.com/races/2027/hong-kong-sail-grand-prix/overview/"),
    ("Perth", date(2027, 2, 20), date(2027, 2, 21), ""),
    ("San Francisco", date(2027, 4, 3), date(2027, 4, 4), ""),
    ("Bermudas", date(2027, 5, 1), date(2027, 5, 2), ""),
    ("Halifax", date(2027, 5, 15), date(2027, 5, 16), ""),
    ("Nueva York", date(2027, 6, 5), date(2027, 6, 6), ""),
    ("Portsmouth", date(2027, 7, 24), date(2027, 7, 25), ""),
    ("Sassnitz", date(2027, 8, 14), date(2027, 8, 15), ""),
    ("Valencia", date(2027, 9, 4), date(2027, 9, 5), ""),
    ("Roma", date(2027, 9, 11), date(2027, 9, 12), ""),
    ("Río de Janeiro", date(2027, 10, 9), date(2027, 10, 10), ""),
    ("Dubái", date(2027, 11, 20), date(2027, 11, 21), ""),
]

LIVE = [
    {
        "title": f"SailGP {city} 2027",
        "description": f"Evento {n} de la temporada 2027 de SailGP: los F50 voladores de los equipos nacionales, "
        "incluidos Los Gallos de España. Se transmite en vivo; en «Dónde verlo» está la señal de cada país.",
        "source": "SailGP",
        "url": SAILGP_WATCH,
        "info_url": info or SAILGP_CALENDAR,
        "starts_on": start,
        "ends_on": end,
        "language": "en",
    }
    for n, (city, start, end, info) in enumerate(SAILGP_2027, start=1)
] + [
    {
        "title": "Louis Vuitton 38ª America's Cup: el Match en Nápoles",
        "description": "El defensor Emirates Team New Zealand contra el ganador de la Louis Vuitton Cup, en AC75, frente a "
        "Nápoles. Se transmite en los canales oficiales de la America's Cup (web y YouTube).",
        "source": "America's Cup",
        "url": "https://www.youtube.com/@americascup",
        "info_url": "https://www.americascup.com/",
        "starts_on": date(2027, 7, 10),
        "ends_on": date(2027, 7, 18),
        "language": "en",
        "is_featured": True,
    },
]

VIDEOS = [
    ("3CAWxbUy3Uk", "SailGP", date(2026, 12, 17), "Wildest SailGP Onboard Moments from 2026",
     "Las cámaras a bordo de los F50 en los momentos más intensos de la temporada 2026."),
    ("cjHqj1VVugM", "SailGP", date(2026, 12, 15), "Los Gallos 2026 Best Races",
     "Las mejores regatas del equipo español de SailGP en 2026, la temporada de sus diez podios."),
    ("EM7KJ7vViww", "SailGP", date(2026, 12, 14), "SailGP 2026: The 5 Wildest Moments That Changed Everything",
     "Los cinco momentos que definieron la temporada 2026 de SailGP."),
    ("47B8CXEXUOM", "World Sailing TV", date(2026, 12, 13), "SSL Gold Cup Río de Janeiro – Día de finales",
     "La transmisión completa del día de finales de la SSL Gold Cup, la copa de naciones en barcos iguales."),
    ("MzufaU8eIQs", "World Sailing TV", date(2026, 12, 18), "Mundial Juvenil de Vela 2026 – Día 4 en vivo",
     "Las regatas del cuarto día del Youth Sailing World Championships en Vilamoura, Portugal."),
    ("a_Fz0SpT1T0", "World Sailing TV", date(2026, 12, 11), "Mundial Juvenil de Vela 2026 – Resumen de team racing",
     "Lo mejor del team racing en la previa del Mundial Juvenil, en Vilamoura."),
    ("G4daw1gph-E", "World Sailing TV", date(2026, 12, 12), "Mundial Juvenil de Vela 2026 – Ceremonia de apertura",
     "La apertura del Youth Sailing World Championships 2026 en Vilamoura, Portugal."),
    ("11a7p03Qgnk", "America's Cup", date(2026, 12, 13), "Ben Ainslie's Last Shot at the Cup",
     "Ben Ainslie vuelve como patrón y timonel del equipo británico GB1 rumbo a Nápoles 2027."),
    ("xAk_n2ohEso", "America's Cup", date(2026, 12, 17), "The Birth and Rise of Luna Rossa",
     "Cómo nació Luna Rossa, desde la 30ª America's Cup en Auckland."),
    ("BkzCsYKE9GA", "America's Cup", date(2026, 12, 4), "Lift off for ARC Team USA",
     "El AC75 del nuevo desafío estadounidense vuela por primera vez en Pensacola."),
    ("osx3hn8c0A8", "America's Cup", date(2026, 11, 3), "Journey to the top: Luna Rossa en la segunda regata preliminar",
     "Todas las victorias de Luna Rossa en la segunda regata preliminar de Nápoles."),
    ("P97d_paevyg", "America's Cup", date(2026, 11, 19), "The Best 6 Moments in America's Cup History",
     "Seis momentos históricos de la America's Cup."),
]

ART = "https://is1-ssl.mzstatic.com/image/thumb/"
PODCASTS = [
    ("On the Wind (59º North)", "en", "https://podcasts.apple.com/us/podcast/brian-karin-sv-delos-replay/id711410636?i=1000805131193",
     date(2026, 12, 1), 85, "Brian & Karin // SV DELOS (Replay)",
     "Andy Schell vuelve a la charla de 2016 con Brian y Karin, de SV Delos, el velero que dio la vuelta al mundo filmando.",
     ART + "Podcasts122/v4/1c/8c/78/1c8c7882-8c1b-0a60-e726-eb53ba67b3c1/mza_9444941464513983506.jpg/600x600bb.jpg"),
    ("On the Wind (59º North)", "en", "https://podcasts.apple.com/us/podcast/dee-caffari-2-round-the-world-a-7th-time/id711410636?i=1000803787496",
     date(2026, 11, 24), 74, "Dee Caffari #2 // Round the World a 7th Time",
     "Dee Caffari, la primera mujer en dar la vuelta al mundo sola contra los vientos dominantes, cuenta su carrera desde 2019.",
     ART + "Podcasts122/v4/1c/8c/78/1c8c7882-8c1b-0a60-e726-eb53ba67b3c1/mza_9444941464513983506.jpg/600x600bb.jpg"),
    ("On the Wind (59º North)", "en", "https://podcasts.apple.com/us/podcast/john-rousmaniere-replay-on-seamanship/id711410636?i=1000802479985",
     date(2026, 11, 17), 66, "John Rousmaniere // On Seamanship (Replay)",
     "Marinería y seguridad con John Rousmaniere, navegante oceánico y autor de clásicos de la vela.",
     ART + "Podcasts122/v4/1c/8c/78/1c8c7882-8c1b-0a60-e726-eb53ba67b3c1/mza_9444941464513983506.jpg/600x600bb.jpg"),
    ("The Sailing Podcast", "en", "https://podcasts.apple.com/us/podcast/mike-golding-from-solo-ocean-racing-to-18-months-of/id1848363144?i=1000806993179",
     date(2026, 12, 11), 66, "Mike Golding: From Solo Ocean Racing to 18 Months of Blue-Water Cruising (Part 3)",
     "Última parte de la entrevista a Mike Golding: de las regatas oceánicas en solitario a un año y medio de crucero.",
     ART + "Podcasts211/v4/66/bf/58/66bf58c3-0779-9897-d5d9-6a3ffdb07439/mza_8288955650280210474.jpeg/600x600bb.jpg"),
    ("The Sailing Podcast", "en", "https://podcasts.apple.com/us/podcast/live-from-amsterdam-theo-stocker-toby-hodges-geek-out/id1848363144?i=1000804416083",
     date(2026, 11, 27), 66, "Live from Amsterdam: 2027's Coolest Sailing Kit",
     "Grabado en METS, la feria de equipamiento náutico más grande del mundo: lo más nuevo para navegar en 2027.",
     ART + "Podcasts211/v4/0e/58/5b/0e585b34-965b-2c98-84a9-aa71e673e3a9/mza_13356101122635782111.jpeg/600x600bb.jpg"),
    ("The Sailing Podcast", "en", "https://podcasts.apple.com/us/podcast/ep-29-the-sailing-geeks-americas-cup-tech-gps-jamming/id1848363144?i=1000801761520",
     date(2026, 11, 13), 60, "The Sailing Geeks: America's Cup Tech, GPS Jamming & Best Sailing Movies",
     "Tecnología de la America's Cup, la interferencia de GPS y las mejores películas de vela.",
     ART + "Podcasts221/v4/7c/96/5e/7c965ec4-5ff9-4130-fd4a-cbd29334c287/mza_16007686353260597307.jpeg/600x600bb.jpg"),
    ("TomaBudaPR Sailing Podcast", "es", "https://podcasts.apple.com/us/podcast/afuego-se-corona-campe%C3%B3n-de-la-copa-de-la-amistad/id1484170545?i=1000807568382",
     date(2026, 12, 15), 125, "¡Afuego se corona campeón de la Copa de la Amistad!",
     "Cómo se dio la victoria de Afuego en la Copa de la Amistad y quiénes fueron los protagonistas.",
     ART + "Podcasts115/v4/0e/1e/42/0e1e42b4-c1ca-e93e-ddec-a40d4767844f/mza_4977708038372148163.jpg/600x600bb.jpg"),
    ("TomaBudaPR Sailing Podcast", "es", "https://podcasts.apple.com/us/podcast/regata-eddie-casellas-en-ponce-qu%C3%A9-pas%C3%B3-con-los-nativos/id1484170545?i=1000806301395",
     date(2026, 12, 8), 107, "Regata Eddie Casellas en Ponce: ¿qué pasó con los Nativos?",
     "La vela tradicional de Puerto Rico: lo que dejó la Regata Eddie Casellas entre los veleros Nativos.",
     ART + "Podcasts221/v4/ab/6e/44/ab6e44b8-ec94-e1b7-2a41-0d5ef25b4afc/mza_11266915889316200379.jpg/600x600bb.jpg"),
    ("Tripulante18 – La Radio Náutica", "es", "https://podcasts.apple.com/us/podcast/308-tripulante18-campeones/id1507654510?i=1000807518402",
     date(2026, 12, 14), 35, "#308 ¡Campeones!",
     "La selección española de vela, campeona de la Copa del Mundo en Río de Janeiro, en el último programa de 2026.",
     ART + "Podcasts125/v4/c4/63/29/c463297b-d5e0-fbb6-a38e-c474feceaaa8/mza_6236643310012173123.jpg/600x600bb.jpg"),
    ("Tripulante18 – La Radio Náutica", "es", "https://podcasts.apple.com/us/podcast/307-tripulante18-lo-%C3%BAltimo-en-catamaranes-voladores/id1507654510?i=1000806245042",
     date(2026, 12, 7), 32, "#307 ¡Lo último en catamaranes voladores!",
     "El Project33, el catamarán volador con el que entrenan tripulaciones de SailGP y la America's Cup, contado por uno de sus creadores.",
     ART + "Podcasts221/v4/36/74/2e/36742eed-5b34-5247-f395-b6dead55d84f/mza_4880203094392143589.jpg/600x600bb.jpg"),
    ("Tripulante18 – La Radio Náutica", "es", "https://podcasts.apple.com/us/podcast/306-tripulante18-blanca-manch%C3%B3n-contra-viento-y-marea/id1507654510?i=1000804928463",
     date(2026, 11, 30), 37, "#306 Blanca Manchón, contra viento y marea",
     "El cierre de temporada de Los Gallos en Abu Dabi y la historia de la windsurfista Blanca Manchón.",
     ART + "Podcasts221/v4/c6/a6/54/c6a654c3-4923-af3b-1e95-30f41d3cb7db/mza_11406584520756714318.jpg/600x600bb.jpg"),
]


class Command(BaseCommand):
    help = "Carga el contenido inicial de Sailor Chat (transmisiones, videos y podcasts reales)."

    @transaction.atomic
    def handle(self, *args, **options):
        created = updated = 0

        def save(url, starts_on=None, **fields):
            nonlocal created, updated
            # Las transmisiones de SailGP comparten el link de «Dónde verlo»: se distinguen por la fecha.
            _, new = Episode.objects.update_or_create(url=url, starts_on=starts_on, defaults=fields)
            created += new
            updated += not new

        for item in LIVE:
            item = dict(item)
            save(item.pop("url"), item.pop("starts_on"), kind=EpisodeKind.LIVE, **item)
        for video_id, source, published, title, description in VIDEOS:
            save(
                f"https://www.youtube.com/watch?v={video_id}",
                kind=EpisodeKind.VIDEO, source=source, published_on=published, title=title,
                description=description, language="en",
            )
        for source, language, url, published, minutes, title, description, art in PODCASTS:
            save(
                url, kind=EpisodeKind.PODCAST, source=source, language=language, published_on=published,
                duration_min=minutes, title=title, description=description, image_url=art,
            )
        self.stdout.write(self.style.SUCCESS(f"Sailor Chat: {created} nuevos, {updated} actualizados."))
