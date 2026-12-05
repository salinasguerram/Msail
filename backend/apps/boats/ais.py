"""
Posición AIS de los barcos con MMSI cargado.

El AIS es la radio que muchos barcos llevan para transmitir su posición; estaciones en tierra la reciben y servicios
como MyShipTracking la venden por API. MSAIL le pide la última posición conocida del barco cuando alguien abre su
página, como mucho una vez cada AIS_REFRESH (para no gastar créditos), y la guarda en la embarcación.

Necesita la clave MYSHIPTRACKING_API_KEY (plan pago o de prueba). Sin clave, la app muestra los links públicos de
MarineTraffic y VesselFinder para ver el barco.
"""

import logging
from datetime import datetime, timedelta

import requests
from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)

API_URL = "https://api.myshiptracking.com/api/v2/vessel"
BULK_URL = "https://api.myshiptracking.com/api/v2/vessel/bulk"
BULK_MAX = 100  # MMSI por consulta (límite del servicio)
AIS_REFRESH = timedelta(minutes=5)
TIMEOUT = 6


def enabled():
    return bool(settings.MYSHIPTRACKING_API_KEY)


def public_links(mmsi):
    """Páginas públicas y gratuitas donde ver el barco por su MMSI."""
    return {
        "marinetraffic": f"https://www.marinetraffic.com/en/ais/details/ships/mmsi:{mmsi}",
        "vesselfinder": f"https://www.vesselfinder.com/vessels/details/{mmsi}",
    }


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _parse_time(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def _get(url, params):
    try:
        response = requests.get(
            url, params=params, headers={"Authorization": f"Bearer {settings.MYSHIPTRACKING_API_KEY}"}, timeout=TIMEOUT
        )
        payload = response.json() if response.content else {}
    except (requests.RequestException, ValueError) as exc:
        logger.warning("AIS: falló la consulta a MyShipTracking (%s): %s", params.get("mmsi"), exc)
        return None
    return payload.get("data") if isinstance(payload, dict) and payload.get("status") == "success" else None


def _save(boat, data, now):
    """Guarda la posición que vino del servicio (la última en el barco y, si es nueva, en su historial)."""
    from .models import BoatPosition

    if not isinstance(data, dict):
        return False
    lat, lng = _number(data.get("lat")), _number(data.get("lng"))
    if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return False
    fields = {
        "ais_lat": lat,
        "ais_lng": lng,
        "ais_speed": _number(data.get("speed")),
        "ais_course": _number(data.get("course")),
        "ais_received": _parse_time(data.get("received")) or now,
    }
    type(boat).objects.filter(pk=boat.pk).update(**fields)
    for key, value in fields.items():
        setattr(boat, key, value)
    BoatPosition.objects.get_or_create(
        boat=boat,
        received=fields["ais_received"],
        defaults={"lat": lat, "lng": lng, "speed": fields["ais_speed"], "course": fields["ais_course"]},
    )
    return True


def _due(boats, now):
    """Barcos con MMSI cuya posición hay que volver a pedir. Se marcan antes de pedir: si falla, no se reintenta enseguida."""
    due = [b for b in boats if b.mmsi and not (b.ais_checked_at and now - b.ais_checked_at < AIS_REFRESH)]
    if due:
        type(due[0]).objects.filter(pk__in=[b.pk for b in due]).update(ais_checked_at=now)
        for boat in due:
            boat.ais_checked_at = now
    return due


def refresh_position(boat):
    """Pide la posición al servicio si hace falta. Devuelve True si se guardó una posición nueva."""
    if not enabled():
        return False
    now = timezone.now()
    if not _due([boat], now):
        return False
    return _save(boat, _get(API_URL, {"mmsi": boat.mmsi, "response": "simple"}), now)


def refresh_many(boats):
    """Lo mismo para varios barcos (la flota de una regata en vivo), de a 100 MMSI por consulta."""
    if not enabled():
        return 0
    now = timezone.now()
    due = _due(list(boats), now)
    saved = 0
    for start in range(0, len(due), BULK_MAX):
        chunk = due[start : start + BULK_MAX]
        rows = _get(BULK_URL, {"mmsi": ",".join(b.mmsi for b in chunk), "response": "simple"})
        by_mmsi = {str(row.get("mmsi")): row for row in rows if isinstance(row, dict)} if isinstance(rows, list) else {}
        saved += sum(_save(boat, by_mmsi.get(boat.mmsi), now) for boat in chunk)
    return saved


def position_data(boat):
    if boat.ais_lat is None or boat.ais_lng is None:
        return None
    return {
        "lat": boat.ais_lat,
        "lng": boat.ais_lng,
        "speed": boat.ais_speed,
        "course": boat.ais_course,
        "received": boat.ais_received,
    }
