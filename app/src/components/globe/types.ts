import type { StyleProp, ViewStyle } from 'react-native';

import type { MapKind, MapPoint } from '@/api/map';

/** Lo que el planeta le avisa a la app cuando se toca algo. */
export type GlobeTap = {
  lat: number;
  lng: number;
  /** Id del punto tocado, si se tocó un pin (si no, se tocó el planeta). */
  pointId: string | null;
};

/** Punto listo para el planeta: con su mini resumen ya escrito en el idioma de la app. */
export type GlobePoint = MapPoint & { typeLabel: string; summary: string };

/** Punto de la capa de clima marino: fuerza (nudos o metros) y dirección en grados. */
export type FieldCell = { lat: number; lng: number; value: number | null; direction: number | null };

/** Celda de la grilla de viento para la hora elegida. */
export type WindCell = { lat: number; lng: number; speed: number | null; direction: number | null };

export type GlobeProps = {
  points: GlobePoint[];
  /** Capas visibles. */
  layers: Record<MapKind, boolean>;
  /** Zona elegida: se marca con un anillo, se resalta el país y la cámara va hacia ahí. */
  selected: { lat: number; lng: number; pointId: string | null; iso?: string | null; zoom?: number } | null;
  /** Capa de viento (null: apagada). */
  wind: WindCell[] | null;
  /** Ubicación aproximada de la persona: el planeta arranca centrado ahí. */
  home?: { lat: number; lng: number } | null;
  /** Vuelo de la cámara hacia un lugar (botón Explorar). Cada objeto nuevo dispara un vuelo. */
  focus?: { lat: number; lng: number; altitude: number } | null;
  /** Cada objeto nuevo vuelve el planeta a la vista inicial, centrado en ese lugar. */
  reset?: { lat: number; lng: number } | null;
  /**
   * Explorar (se puede tocar), de fondo (fuera de Explorar: gira despacio) o en un lugar (Clima marino: cerca y quieto).
   * Al volver a Explorar regresa a la vista que se dejó.
   */
  view?: { mode: 'explore' | 'background' | 'place'; lat?: number; lng?: number; altitude?: number };
  /** Clima marino de una zona: viento, olas o corriente (tiene prioridad sobre el viento de todo el planeta). */
  field?: { kind: 'wind' | 'waves' | 'currents'; step: number; cells: FieldCell[] } | null;
  /** Tamaño del espacio libre (px) cuando el planeta es el fondo de una pantalla con contenido encima. */
  /** Hueco libre (w × h) y su centro; `size`: lado del cuadro del planeta si no sale del hueco (celular). */
  frame?: { w: number; h: number; dx?: number; dy?: number; size?: number } | null;
  onTap: (tap: GlobeTap) => void;
  /** País de la zona elegida, en el idioma de la app (null si se tocó el mar). */
  onCountry?: (country: { name: string | null; iso: string | null }) => void;
  style?: StyleProp<ViewStyle>;
  /** Etiqueta para lectores de pantalla. */
  accessibilityLabel?: string;
};

/** Mensajes de la app al planeta. */
export type ToGlobe =
  | { type: 'points'; points: GlobePoint[]; layers: Record<MapKind, boolean> }
  /** zoom: acercarse a ese punto exacto (un pueblo, mi ubicación) en vez de mostrar el país entero. */
  | { type: 'select'; lat: number; lng: number; pointId: string | null; iso?: string | null; zoom?: number }
  | { type: 'clear' }
  | { type: 'wind'; cells: WindCell[] | null }
  | { type: 'home'; lat: number; lng: number }
  | { type: 'fly'; lat: number; lng: number; altitude: number }
  | { type: 'reset'; lat: number; lng: number }
  | { type: 'zoom'; factor: number }
  /** Un gesto que llegó a la página de afuera en vez de al planeta (ver Globe.web.tsx); x, y relativos al planeta. */
  | { type: 'pointer'; phase: 'down' | 'move' | 'up'; x: number; y: number }
  | { type: 'view'; mode: 'explore' | 'background' | 'place'; lat?: number; lng?: number; altitude?: number }
  | { type: 'field'; kind: 'wind' | 'waves' | 'currents'; step: number; cells: FieldCell[] | null }
  | { type: 'frame'; w: number; h: number; dx: number; dy: number; size?: number };

/** Mensajes del planeta a la app. */
export type FromGlobe =
  | { type: 'ready' }
  | ({ type: 'tap' } & GlobeTap)
  | { type: 'country'; name: string | null; iso: string | null }
  | { type: 'error'; message: string }
  // Tamaño que el navegador le da a la página del planeta (para detectar si no coincide con su marco).
  | { type: 'viewport'; w: number; h: number };
