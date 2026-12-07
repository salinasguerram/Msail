/**
 * Fechas sin hora que manda la API (AAAA-MM-DD): inicio de una regata, día del pronóstico, fecha de un resultado...
 *
 * Se leen al mediodía local: `new Date('2027-03-07')` sería la medianoche UTC y en América caería el día anterior.
 */

/** 'AAAA-MM-DD' de la API como fecha local, al mediodía. */
export function apiDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

/** Días que faltan desde hoy hasta esa fecha (0 = hoy, negativo = ya pasó). */
export function daysUntil(value: string) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((apiDate(value).getTime() - today.getTime()) / 86_400_000);
}

/** «Marzo de 2027»: el mes con mayúscula, en el idioma de la app. */
export function monthLabel(date: Date, language: string) {
  const label = date.toLocaleDateString(language, { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
