"""
Fotos de portada con licencia libre (Wikimedia Commons) para regatas y noticias que todavía no tienen.

Uso: python manage.py seed_photos   (después de seed_events y seed_news)
Se puede correr varias veces.

- Solo fotos de Commons con licencia CC BY, CC BY-SA, CC0 o dominio público: el crédito (autor y licencia) queda en
  la regata o la noticia, y la app lo muestra.
- No pisa una portada subida desde el panel: solo completa las vacías o cambia las que cargó este mismo comando
  (las que tienen «Wikimedia Commons» en el crédito).
- La misma foto puede servir para varias regatas de una serie (SailGP, J/24...). Se baja una vez por archivo.
"""

import json
import time
import urllib.error
import urllib.parse
import urllib.request

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand

from apps.events.models import Event
from apps.news.models import Article

COMMONS = "Wikimedia Commons"
USER_AGENT = "msail-photos/1.0"

# Archivo de Commons, autor (como lo pide la página del archivo) y licencia.
FILES = {
    'File:2012 Sydney-Hobart Start.jpg': ('Albinfo', 'CC BY-SA 3.0'),
    'File:251000 - Sailing Peter Thompson action 4 - 3b - 2000 Sydney race photo.jpg': ('Sport the library', 'CC BY-SA 3.0'),
    'File:49er sail boats.jpg': ('Noahsachs', 'CC BY-SA 3.0'),
    'File:50ª edição da Semana Internacional de Vela de Ilhabela (53075808393).jpg': ('Marinha do Brasil', 'CC BY-SA 2.0'),
    'File:Bahía de Palma.jpg': ('Fernando2787', 'CC BY-SA 3.0'),
    'File:Brazilian and German Star-class crews racing at the 2012 Olympics.jpg': ('Caroline Granycome', 'CC BY-SA 2.0'),
    'File:C.GREGORY-INEOS BRITANNIA 20240516 DJI 0719.jpg': ('Danwilkinson1414', 'CC BY-SA 4.0'),
    'File:Cape Sounio, Attiki, Greece (3734903980).jpg': ('Tilemahos Efthimiadis', 'CC BY-SA 2.0'),
    'File:Chicago To Mackinac 2011 - 5944413249.jpg': ('Bob Haarmans', 'CC BY 2.0'),
    'File:Clipper Race in Punta del Este.jpg': ('Pipe310593', 'CC BY-SA 4.0'),
    'File:Comanche, TRANSPAC 2017 Record Finish.jpg': ('Phil Uhl', 'CC BY-SA 4.0'),
    'File:Cowes Week 2018 - geograph.org.uk - 5867917.jpg': ('Peter Trimming', 'CC BY-SA 2.0'),
    'File:Emirates GBR SailGP Team F50 Race Boat.jpg': ('Danwilkinson1414', 'CC0'),
    'File:Ineos Team UK AC75.png': ('Geoff McKay', 'CC BY 2.0'),
    'File:J-24 sailboats racing at Europameisterschaft 2007.jpg': ('Jmulrich', 'CC BY-SA 3.0'),
    'File:J70 Boote auf der Alster in Hamburg.jpg': ('Lars Wehrmann', 'CC BY-SA 4.0'),
    'File:Karibik - Brit. Jungferninseln - Tortola – Nanny Cay - panoramio.jpg': ('giggel', 'CC BY 3.0'),
    'File:Kiel Week 2023-06-24 (4).jpg': ('Siegbert Brey', 'CC BY-SA 4.0'),
    'File:MasterLock Comanche and LawConnect at starting gun 2024.jpg': ('Dicklyon', 'CC BY-SA 4.0'),
    'File:Middle Sea Race at Grand Harbour.jpg': ('Noport', 'CC BY-SA 4.0'),
    'File:Optimist dinghies.jpg': ('Gurthg Shae', 'CC BY-SA 4.0'),
    'File:P4031020 fot J Kula - Trofeo Princessa Sophia 2013 - Majorka.jpg': ('Jarosław Kula', 'CC BY-SA 3.0'),
    'File:Regata 1.JPG': ('MIKEMDP', 'CC BY-SA 4.0'),
    'File:Regata Recife-Fernando de Noronha (Refeno) - 2023 (53234580928).jpg': ('Marinha do Brasil', 'CC BY-SA 2.0'),
    'File:Sailboat. Banderas Bay (32774492385).jpg': ('terri_bateman', 'CC0'),
    'File:Sailboats, Bay of Islands, 2013 (01).jpg': ('Bahnfrend', 'CC BY-SA 4.0'),
    'File:Sailing In Dun Laoghaire (5839991203) (4).jpg': ('William Murphy', 'CC BY-SA 2.0'),
    'File:Sailing Öresund (3936052803).jpg': ('Håkan Dahlström', 'CC BY 2.0'),
    'File:Saint Tropez 2012 - start of the IYRU 15mR class.jpg': ('Donan Raven', 'CC BY-SA 4.0'),
    'File:Start of the Fastnet Race, off Cowes, Isle of Wight, England (3).jpg': ('ITookSomePhotos', 'CC BY-SA 4.0'),
    'File:Windsurf em Fortaleza.jpg': ('Otávio Nogueira', 'CC BY 2.0'),
}

# Regata (slug) → archivo de Commons.
EVENT_PHOTOS = {
    '37a-refeno-regata-internacional-recife-fernando-de-noronha': 'File:Regata Recife-Fernando de Noronha (Refeno) - 2023 (53234580928).jpg',
    '38a-americas-cup-match': 'File:C.GREGORY-INEOS BRITANNIA 20240516 DJI 0719.jpg',
    '44a-copa-del-rey-mapfre': 'File:Bahía de Palma.jpg',
    'admirals-cup-2027': 'File:Start of the Fastnet Race, off Cowes, Isle of Wight, England (3).jpg',
    'aegean-600-2027': 'File:Cape Sounio, Attiki, Greece (3734903980).jpg',
    'bacardi-cup-2027-100a-edicion': 'File:Brazilian and German Star-class crews racing at the 2012 Olympics.jpg',
    'bacardi-invitational-regatta-2027': 'File:J70 Boote auf der Alster in Hamburg.jpg',
    'bay-of-islands-sailing-week-2027': 'File:Sailboats, Bay of Islands, 2013 (01).jpg',
    'bvi-spring-regatta-sailing-festival-2027': 'File:Karibik - Brit. Jungferninseln - Tortola – Nanny Cay - panoramio.jpg',
    'campeonato-europeo-j24-2027': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'campeonato-midwinter-j24-2027': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'campeonato-mundial-24-metre-2027': 'File:251000 - Sailing Peter Thompson action 4 - 3b - 2000 Sydney race photo.jpg',
    'campeonato-mundial-de-optimist-2027': 'File:Optimist dinghies.jpg',
    'campeonato-mundial-de-vela-2027-fortaleza': 'File:Windsurf em Fortaleza.jpg',
    'campeonato-mundial-de-vela-2027-gdynia': 'File:49er sail boats.jpg',
    'campeonato-mundial-j24-2027': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'campeonato-norteamericano-j24-2027': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'campeonato-sudamericano-j24-2027': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'chicago-yacht-club-race-to-mackinac-2027': 'File:Chicago To Mackinac 2011 - 5944413249.jpg',
    'copa-rolex-circuito-atlantico-sur-2026': 'File:Clipper Race in Punta del Este.jpg',
    'cowes-week-2027': 'File:Cowes Week 2018 - geograph.org.uk - 5867917.jpg',
    'garmin-orc-world-championship-2027': 'File:Sailing Öresund (3936052803).jpg',
    'kieler-woche-2027': 'File:Kiel Week 2023-06-24 (4).jpg',
    'les-voiles-de-saint-tropez-2027': 'File:Saint Tropez 2012 - start of the IYRU 15mR class.jpg',
    'louis-vuitton-cup-2027': 'File:Ineos Team UK AC75.png',
    'mexorc-2026': 'File:Sailboat. Banderas Bay (32774492385).jpg',
    'regata-buenos-aires-rio-de-janeiro-2026': 'File:Regata 1.JPG',
    'rolex-fastnet-race-2027': 'File:Start of the Fastnet Race, off Cowes, Isle of Wight, England (3).jpg',
    'rolex-middle-sea-race-2026': 'File:Middle Sea Race at Grand Harbour.jpg',
    'rolex-middle-sea-race-2027': 'File:Middle Sea Race at Grand Harbour.jpg',
    'rolex-sydney-hobart-yacht-race-2026': 'File:MasterLock Comanche and LawConnect at starting gun 2024.jpg',
    'sailgp-bermudas-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-dubai-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-halifax-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-hong-kong-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-nueva-york-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-portsmouth-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-rio-de-janeiro-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-roma-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-san-francisco-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'sailgp-sassnitz-2027': 'File:Emirates GBR SailGP Team F50 Race Boat.jpg',
    'semana-internacional-de-vela-de-ilhabela-2026': 'File:50ª edição da Semana Internacional de Vela de Ilhabela (53075808393).jpg',
    'transpac-2027': 'File:Comanche, TRANSPAC 2017 Record Finish.jpg',
    'trofeo-princesa-sofia-2027': 'File:P4031020 fot J Kula - Trofeo Princessa Sophia 2013 - Majorka.jpg',
    'volvo-dun-laoghaire-regatta-2027': 'File:Sailing In Dun Laoghaire (5839991203) (4).jpg',
}

# Noticia (slug) → archivo de Commons.
ARTICLE_PHOTOS = {
    'abren-las-inscripciones-para-la-aegean-600-2027': 'File:Cape Sounio, Attiki, Greece (3734903980).jpg',
    'bvi-spring-regatta-2027-aviso-de-regata-publicado': 'File:Karibik - Brit. Jungferninseln - Tortola – Nanny Cay - panoramio.jpg',
    'django-7x-gana-la-47a-rolex-middle-sea-race': 'File:Middle Sea Race at Grand Harbour.jpg',
    'fastnet-2027-largada-en-cowes-el-24-de-julio': 'File:Start of the Fastnet Race, off Cowes, Isle of Wight, England (3).jpg',
    'j24-el-mundial-2027-sera-en-rochester-del-2-al-9-de-octubre': 'File:J-24 sailboats racing at Europameisterschaft 2007.jpg',
    'la-bacardi-cup-llega-a-su-edicion-numero-100': 'File:Brazilian and German Star-class crews racing at the 2012 Olympics.jpg',
    'la-rolex-sydney-hobart-larga-el-26-de-diciembre': 'File:2012 Sydney-Hobart Start.jpg',
    'mundial-orc-2027-en-copenhague-inscripciones-abiertas': 'File:Sailing Öresund (3936052803).jpg',
    'nola-campeon-general-orc-de-la-44a-copa-del-rey-mapfre': 'File:Bahía de Palma.jpg',
}


def credit(file):
    author, license_name = FILES[file]
    return f"Foto: {author} · {license_name} · {COMMONS}"


def fetch(url, attempts=5):
    """GET con reintentos: Commons responde 429 si se le pide muy seguido."""
    for attempt in range(attempts):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=60).read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == attempts - 1:
                raise
            time.sleep(15 * (attempt + 1))


def download(file):
    """Versión de 1280 px de ancho (un tamaño estándar de Commons; la original puede pesar decenas de MB)."""
    query = urllib.parse.urlencode(
        {"action": "query", "format": "json", "titles": file, "prop": "imageinfo", "iiprop": "url", "iiurlwidth": "1280"}
    )
    page = next(iter(json.loads(fetch(f"https://commons.wikimedia.org/w/api.php?{query}"))["query"]["pages"].values()))
    info = page["imageinfo"][0]
    time.sleep(2)
    return fetch(info.get("thumburl") or info["url"])


class Command(BaseCommand):
    help = "Pone fotos con licencia libre (Wikimedia Commons) en las regatas y noticias sin portada."

    def handle(self, *args, **options):
        cache = {}

        def image(file, name):
            if file not in cache:
                cache[file] = download(file)
            return ContentFile(cache[file], name=f"{name}.jpg")

        done = 0
        for model, photos, credit_field in ((Event, EVENT_PHOTOS, "cover_credit"), (Article, ARTICLE_PHOTOS, "cover_credit")):
            for slug, file in photos.items():
                item = model.objects.filter(slug=slug).first()
                if not item:
                    continue
                current = getattr(item, credit_field)
                # Una portada del panel no se toca; una de este comando solo se cambia si cambió el archivo.
                if item.cover and COMMONS not in current:
                    continue
                if item.cover and current == credit(file):
                    continue
                item.cover = image(file, slug)
                setattr(item, credit_field, credit(file))
                item.save()
                done += 1
                self.stdout.write(f"  {slug}")
        self.stdout.write(self.style.SUCCESS(f"{done} portadas cargadas de Wikimedia Commons."))
