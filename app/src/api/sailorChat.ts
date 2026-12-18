import { api } from '@/api/client';
import type { MsailingVideo } from '@/api/msailing';

export type EpisodeKind = 'live' | 'podcast' | 'video';

/** Una transmisión, un episodio de podcast o un video de Sailor Chat. */
export type Episode = {
  id: number;
  kind: EpisodeKind;
  title: string;
  description: string;
  /** Canal o programa (SailGP, On the Wind…). */
  source: string;
  /** Donde se ve o se escucha. Vacío sin Premium. */
  url: string;
  /** Página del evento (transmisiones). Vacío sin Premium. */
  info_url: string;
  image: string | null;
  language: 'es' | 'en';
  boat_classes: string[];
  published_on: string | null;
  duration_min: number | null;
  starts_on: string | null;
  ends_on: string | null;
  is_featured: boolean;
  /** La transmisión es hoy. */
  live_now: boolean;
  /** Sin Premium: se ve el título, sin el link. */
  locked: boolean;
};

export type SailorChatRoom = {
  live: Episode[];
  videos: Episode[];
  podcasts: Episode[];
  /** Los tips de MSailing. */
  tips: MsailingVideo[];
  premium_locked: boolean;
};

// Con la sesión (si hay): así a los suscriptores Premium les llegan los links.
export const getSailorChat = () => api<SailorChatRoom>('/sailor-chat/');
