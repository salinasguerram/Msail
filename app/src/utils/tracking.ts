/**
 * Nombre del servicio de seguimiento de la flota a partir del link que carga el equipo en el panel
 * (para el botón: «Ver la flota en vivo en YB Races»). Si no es uno conocido, el dominio del link.
 */
const PROVIDERS: [RegExp, string][] = [
  [/(^|\.)yb\.tl$|(^|\.)ybtracking\.com$/, 'YB Races'],
  [/(^|\.)vakaros\.com$/, 'Vakaros RaceSense'],
  [/(^|\.)tractrac\.com$/, 'TracTrac'],
  [/(^|\.)kattack\.com$/, 'Kattack'],
  [/(^|\.)estela\.co$/, 'Estela'],
  [/(^|\.)tacktracker\.com$/, 'TackTracker'],
  [/(^|\.)marinetraffic\.com$/, 'MarineTraffic'],
];

export function trackingProvider(url: string): string {
  const host = (url.match(/^https?:\/\/([^/:?#]+)/i)?.[1] ?? '').toLowerCase();
  return PROVIDERS.find(([pattern]) => pattern.test(host))?.[1] ?? host.replace(/^www\./, '');
}
