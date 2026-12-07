"""
Cuentas sobre el mapa que usan varias partes de MSAIL: distancia entre dos puntos y rumbo de uno a otro.

Las distancias usan la fórmula del haversine (la Tierra como esfera): sobra precisión para sedes, marinas,
profesionales cercanos y recorridos de regatas.
"""

import math

EARTH_RADIUS_KM = 6371.0
EARTH_RADIUS_NM = 3440.065  # millas náuticas

_RAD = math.pi / 180


def _central_angle(lat1, lng1, lat2, lng2):
    """Ángulo (radianes) entre dos puntos visto desde el centro de la Tierra."""
    a = (
        math.sin((lat2 - lat1) * _RAD / 2) ** 2
        + math.cos(lat1 * _RAD) * math.cos(lat2 * _RAD) * math.sin((lng2 - lng1) * _RAD / 2) ** 2
    )
    return 2 * math.asin(math.sqrt(a))


def distance_km(lat1, lng1, lat2, lng2):
    """Kilómetros entre dos puntos."""
    return EARTH_RADIUS_KM * _central_angle(float(lat1), float(lng1), float(lat2), float(lng2))


def distance_nm(lat1, lng1, lat2, lng2):
    """Millas náuticas entre dos puntos."""
    return EARTH_RADIUS_NM * _central_angle(float(lat1), float(lng1), float(lat2), float(lng2))


def bearing(lat1, lng1, lat2, lng2):
    """Rumbo inicial (grados, 0 = norte, en sentido horario) para ir del primer punto al segundo."""
    y = math.sin((lng2 - lng1) * _RAD) * math.cos(lat2 * _RAD)
    x = math.cos(lat1 * _RAD) * math.sin(lat2 * _RAD) - math.sin(lat1 * _RAD) * math.cos(lat2 * _RAD) * math.cos(
        (lng2 - lng1) * _RAD
    )
    return (math.degrees(math.atan2(y, x)) + 360) % 360
