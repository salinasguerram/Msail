import { Platform } from 'react-native';

/**
 * Dónde está la web de MSAIL, de la que el planeta toma sus texturas (app/public/textures).
 * En la web, la misma página; en el celular, la web publicada (o EXPO_PUBLIC_WEB_URL si se cambia el dominio).
 */
export const GLOBE_ASSETS =
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin
    : process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://msail-league.vercel.app';
