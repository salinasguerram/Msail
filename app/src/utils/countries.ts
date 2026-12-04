/**
 * Códigos de país como se usan en la vela (World Sailing usa los del COI: Chile es CHI, Alemania GER...)
 * y la bandera de cada país (imagen chica de flagcdn.com: en Windows los emojis de bandera salen como letras).
 */
const SAILING_CODES: Record<string, string> = {
  AE: 'UAE', AG: 'ANT', AR: 'ARG', AU: 'AUS', BM: 'BER', BR: 'BRA', CA: 'CAN', CL: 'CHI', DE: 'GER', DK: 'DEN',
  ES: 'ESP', FR: 'FRA', GB: 'GBR', GR: 'GRE', HK: 'HKG', HR: 'CRO', IT: 'ITA', JP: 'JPN', MC: 'MON', MT: 'MLT',
  MX: 'MEX', NL: 'NED', NZ: 'NZL', PE: 'PER', PL: 'POL', PT: 'POR', SE: 'SWE', US: 'USA', UY: 'URU', ZA: 'RSA',
};

/** «AR» → «ARG», como en las planillas de regata. Si no está en la lista, el código de dos letras. */
export const sailingCode = (iso: string | null | undefined) => (iso ? (SAILING_CODES[iso.toUpperCase()] ?? iso.toUpperCase()) : '');

/** Imagen de la bandera (40 px de ancho). */
export const flagUrl = (iso: string) => `https://flagcdn.com/w40/${iso.toLowerCase()}.png`;
