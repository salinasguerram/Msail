import type { TFunction } from 'i18next';

import { ApiError, NetworkError } from '@/api/client';

/** Convierte un error de la API en un mensaje para mostrar arriba del formulario. */
export function errorMessage(error: unknown, t: TFunction): string {
  if (error instanceof NetworkError) return t('auth.networkError');
  if (error instanceof ApiError && error.status === 429) {
    // Se superó el límite de intentos de esa acción: se muestra cuánto falta.
    const seconds = Number((error.data as { retry_after?: number } | null)?.retry_after);
    if (!(seconds > 0)) return t('auth.throttled');
    // Hasta un minuto y medio en segundos; después, en minutos (redondeando para arriba).
    return seconds <= 90 ? t('auth.throttledWait', { seconds }) : t('auth.throttledWaitMinutes', { count: Math.ceil(seconds / 60) });
  }
  if (error instanceof ApiError && error.summary) return error.summary;
  return t('auth.genericError');
}

/** Error de un campo puntual devuelto por la API (ej. "email" ya registrado). */
export function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.field(field) : undefined;
}

/**
 * Todos los errores por campo que devolvió la API, el primero de cada uno: `{ name: 'Obligatorio.' }`.
 * Null si el error no vino con campos (sin conexión, error del servidor...).
 */
export function fieldErrors(error: unknown): Record<string, string> | null {
  const data = (error as { data?: unknown } | null)?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? String(value[0]) : String(value)]));
}

export const isEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value.trim());

/** La API respondió que eso no existe (o ya no está publicado). */
export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
