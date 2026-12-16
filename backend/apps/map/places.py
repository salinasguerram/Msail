"""
Buscar lugares (país, ciudad, pueblo, bahía…) para centrar el planeta: «Chile», «España», «Papudo».

Se usa Nominatim, el buscador de OpenStreetMap. Sus reglas de uso piden identificar la app, no pedir búsquedas
mientras se escribe (por eso la app busca lugares recién al confirmar) y no repetir la misma consulta: cada búsqueda
se guarda un día en el caché, así dos personas que buscan «Papudo» generan un solo pedido.
"""

import os

import requests
from django.core.cache import cache

from apps.core.text import normalize

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Nominatim exige un User-Agent que identifique a la app (se puede cambiar desde la configuración del servidor).
USER_AGENT = os.environ.get("GEOCODER_USER_AGENT", "MSAIL/1.0")
TIMEOUT = 8
CACHE_SECONDS = 24 * 60 * 60
MAX_RESULTS = 5
MAX_QUERY = 80


def _place(item):
    """Un resultado de Nominatim, reducido a lo que muestra la app: nombre, dónde queda y coordenadas."""
    name = item.get("name") or item.get("display_name", "").split(",")[0]
    # «Papudo, Provincia de Petorca, Región de Valparaíso, Chile» → lo que va después del nombre, sin repetirlo.
    parts = [p.strip() for p in item.get("display_name", "").split(",")]
    subtitle = ", ".join(p for p in parts[1:] if p and p != name)
    return {
        "name": name,
        "subtitle": subtitle,
        "kind": item.get("addresstype") or item.get("type") or "",
        "country": ((item.get("address") or {}).get("country_code") or "").upper() or None,
        "lat": round(float(item["lat"]), 5),
        "lng": round(float(item["lon"]), 5),
    }


def search_places(query, language="es"):
    """Hasta 5 lugares para el texto buscado. [] si no hay nada o si Nominatim no responde (no se guarda en caché)."""
    query = " ".join(query.split())[:MAX_QUERY]
    if len(query) < 2:
        return []
    key = f"places:{language}:{normalize(query)}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    try:
        response = requests.get(
            NOMINATIM_URL,
            params={"q": query, "format": "jsonv2", "limit": MAX_RESULTS, "addressdetails": 1, "accept-language": language},
            headers={"User-Agent": USER_AGENT},
            timeout=TIMEOUT,
        )
        response.raise_for_status()
        results = [_place(item) for item in response.json() if item.get("lat") and item.get("lon")]
    except (requests.RequestException, ValueError):
        return []
    cache.set(key, results, CACHE_SECONDS)
    return results


def locate(city, country, address=""):
    """
    Coordenadas de una ciudad (o de una dirección en esa ciudad) en un país, para ubicar en el planeta algo que cargó
    un usuario (un servicio, un aviso). Prueba primero con la dirección y después solo con la ciudad. None si no la
    encuentra en ese país.
    """
    if not city:
        return None
    queries = [", ".join(p for p in [address, city, country.name_en] if p), f"{city}, {country.name_en}"]
    for query in dict.fromkeys(queries):
        places = [p for p in search_places(query) if p["country"] in (None, country.iso_code)]
        if places:
            return places[0]["lat"], places[0]["lng"]
    return None
