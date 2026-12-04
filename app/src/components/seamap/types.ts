export type SeaMapMode = 'chart' | 'wind' | 'fleet';

export type SeaMapWindCell = { lat: number; lng: number; speed: number | null; direction: number | null };

export type SeaMapBoat = {
  id: number;
  name: string;
  color: string;
  /** Recorrido [lat, lng]. */
  track: [number, number][];
  /** Última posición conocida. */
  pos: [number, number] | null;
  /** Rumbo sobre el fondo (grados). */
  cog: number | null;
  /** Nudos. */
  speed: number | null;
};

export type ToSeaMap =
  | { type: 'view'; lat: number; lng: number; zoom: number }
  | { type: 'mode'; mode: SeaMapMode }
  | { type: 'wind'; cells: SeaMapWindCell[] | null }
  | { type: 'fleet'; boats: SeaMapBoat[] }
  | { type: 'focusBoat'; id: number | null };

export type FromSeaMap = { type: 'ready' } | { type: 'boat'; id: number };

export type SeaMapProps = {
  center: { lat: number; lng: number };
  zoom?: number;
  mode: SeaMapMode;
  wind: SeaMapWindCell[] | null;
  boats: SeaMapBoat[];
  focusBoat: number | null;
  onBoat?: (id: number) => void;
  style?: object;
  accessibilityLabel?: string;
};
