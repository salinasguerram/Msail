/**
 * Fechas escritas a mano: se aceptan «DD/MM/AAAA» (como se escribe en Argentina), «DD-MM-AAAA» y «AAAA-MM-DD».
 * A la API siempre se manda AAAA-MM-DD.
 */

/** Deja solo números, «/» y «-» mientras se escribe. */
export const typeDate = (value: string) => value.replace(/[^\d/-]/g, '').slice(0, 10);

/** La fecha en formato AAAA-MM-DD, o null si no es una fecha real (ej. 31/02). */
export function toIsoDate(value: string): string | null {
  const text = value.trim();
  let year: number;
  let month: number;
  let day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
    if (!match) return null;
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const isDate = (value: string) => toIsoDate(value) !== null;

/** Pasa una fecha de la API (AAAA-MM-DD) a como la ve el usuario (DD/MM/AAAA). */
export function fromIsoDate(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value ?? '';
}
