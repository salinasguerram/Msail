import { SATELLITE } from '@/components/globe/satellite';

import type { SeaMapTiles } from './seaMapHtml';

/** Imagen satelital: la misma que usa el planeta de cerca (Esri, o la de la cuenta propia si está configurada). */
export const SEA_MAP_TILES: SeaMapTiles = {
  satellite: SATELLITE?.url ?? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  satelliteAttribution: SATELLITE?.attribution ?? 'Imágenes © Esri, Maxar, Earthstar Geographics',
};
