import { api } from '@/api/client';
import { toFormData, type PickedImage } from '@/api/photos';

/** Los cuatro tipos de aviso de Ofertas. */
export type OfferKind = 'job' | 'boat' | 'outing' | 'project';
export const OFFER_KINDS: OfferKind[] = ['job', 'boat', 'outing', 'project'];

/** Ícono de Ionicons de cada tipo. */
export const OFFER_ICONS = {
  job: 'briefcase-outline',
  boat: 'boat-outline',
  outing: 'sunny-outline',
  project: 'construct-outline',
} as const;

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'MXN', 'ARS', 'BRL', 'CLP', 'UYU', 'AUD', 'NZD', 'CAD', 'CHF'];

export type OfferPhoto = { id: number; image: string };

export type OfferSummary = {
  id: number;
  kind: OfferKind;
  title: string;
  city: string;
  country: string;
  country_name: string;
  boat_class: string | null;
  /** null: a convenir o sin costo. */
  price: string | null;
  currency: string;
  /** AAAA-MM-DD: la fecha de la salida o de inicio. */
  date: string | null;
  cover: string | null;
  approved_at: string | null;
};

export type OfferDetail = OfferSummary & {
  description: string;
  photos: OfferPhoto[];
  /** Nombre e inicial del apellido de quien lo publicó. */
  author: string;
  author_id: number;
  is_mine: boolean;
  /** Mi mensaje de «Me interesa», si ya escribí. */
  my_interest: { message: string; updated_at: string } | null;
  expires_at: string | null;
};

export type OfferFilters = { kind?: OfferKind | null; country?: string | null; q?: string | null };
export type OfferFilterOptions = {
  kinds: { value: OfferKind; count: number }[];
  countries: { value: string; label: string; count: number }[];
};

type Page<T> = { count: number; next: string | null; results: T[] };

export function getOffers(filters: OfferFilters, page = 1) {
  const query = new URLSearchParams({ page: String(page) });
  if (filters.kind) query.set('kind', filters.kind);
  if (filters.country) query.set('country', filters.country);
  if (filters.q?.trim()) query.set('q', filters.q.trim());
  return api<Page<OfferSummary>>(`/offers/?${query}`);
}

export const getOfferFilterOptions = () => api<OfferFilterOptions>('/offers/filters/');
export const getOffer = (id: number | string) => api<OfferDetail>(`/offers/${id}/`);
export const sendInterest = (id: number, message: string) =>
  api<{ message: string; updated_at: string }>(`/offers/${id}/interest/`, { method: 'POST', body: { message } });

// ---------- Mis avisos

export type OfferStatus = 'pending' | 'approved' | 'rejected' | 'hidden';

export type MyOffer = {
  id: number;
  kind: OfferKind;
  title: string;
  description: string;
  country: string;
  country_name: string;
  city: string;
  /** Slug de la clase. */
  boat_class: string | null;
  boat_class_name: string | null;
  price: string | null;
  currency: string;
  date: string | null;
  status: OfferStatus;
  review_note: string;
  /** Abierto (quien lo publicó lo puede cerrar, por ejemplo, si vendió el barco). */
  is_active: boolean;
  approved_at: string | null;
  expires_at: string | null;
  is_expired: boolean;
  /** Se ve en Ofertas: aprobado, abierto y sin vencer. */
  is_visible: boolean;
  /** Se puede renovar otros 60 días (última semana o ya vencido). */
  can_renew: boolean;
  photos: OfferPhoto[];
  interests_count: number;
  created_at: string;
};

export type OfferInput = {
  kind: OfferKind;
  title: string;
  description: string;
  country: string;
  city: string;
  boat_class: string | null;
  price: string | null;
  currency: string;
  date: string | null;
};

export type OfferInterest = { id: number; user_id: number; name: string; email: string; message: string; created_at: string; updated_at: string };

export const getMyOffers = () => api<MyOffer[]>('/offers/mine/');
export const getMyOffer = (id: number | string) => api<MyOffer>(`/offers/mine/${id}/`);
export const createOffer = (body: OfferInput) => api<MyOffer>('/offers/mine/', { method: 'POST', body });
export const updateOffer = (id: number, body: Partial<OfferInput> & { is_active?: boolean }) =>
  api<MyOffer>(`/offers/mine/${id}/`, { method: 'PATCH', body });
export const deleteOffer = (id: number) => api(`/offers/mine/${id}/`, { method: 'DELETE' });
export const renewOffer = (id: number) => api<MyOffer>(`/offers/mine/${id}/renew/`, { method: 'POST' });
export const getOfferInterests = (id: number) => api<OfferInterest[]>(`/offers/mine/${id}/interests/`);
export async function uploadOfferPhoto(id: number, asset: PickedImage) {
  return api<OfferPhoto>(`/offers/mine/${id}/photos/`, { method: 'POST', body: await toFormData(asset) });
}
export const deleteOfferPhoto = (id: number, photo: number) => api(`/offers/mine/${id}/photos/${photo}/`, { method: 'DELETE' });
