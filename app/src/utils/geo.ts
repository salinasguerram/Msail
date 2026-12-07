const EARTH_RADIUS_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distancia en km entre dos puntos (fórmula del haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * Millas náuticas entre dos puntos cercanos (aproximación plana: un grado de latitud son 60 millas). Para tramos
 * cortos, como los puntos del GPS de un barco cada pocos segundos, es igual de precisa y mucho más barata.
 */
export function shortDistanceNm(lat1: number, lng1: number, lat2: number, lng2: number) {
  return Math.hypot((lat2 - lat1) * 60, (lng2 - lng1) * 60 * Math.cos(rad(lat1)));
}

/** Rumbo inicial (grados, 0 = norte, en sentido horario) para ir del primer punto al segundo. */
export function bearing(lat1: number, lng1: number, lat2: number, lng2: number) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
