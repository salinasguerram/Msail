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


def refresh_position(boat):
    """Pide la posición al servicio si hace falta. Devuelve True si se guardó una posición nueva."""
    if not boat.mmsi or not enabled():
        return False
    now = timezone.now()
    if boat.ais_checked_at and now - boat.ais_checked_at < AIS_REFRESH:
        return False
    # Se marca antes de pedir: si el servicio falla, no se reintenta en cada visita.
    type(boat).objects.filter(pk=boat.pk).update(ais_checked_at=now)
    boat.ais_checked_at = now
    try:
        response = requests.get(
            API_URL,
            params={"mmsi": boat.mmsi, "response": "simple"},
            headers={"Authorization": f"Bearer {settings.MYSHIPTRACKING_API_KEY}"},
            timeout=TIMEOUT,
        )
        payload = response.json() if response.content else {}
    except (requests.RequestException, ValueError) as exc:
        logger.warning("AIS: no se pudo pedir la posición de %s: %s", boat.mmsi, exc)
        return False
    data = payload.get("data") if isinstance(payload, dict) and payload.get("status") == "success" else None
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
    return True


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
