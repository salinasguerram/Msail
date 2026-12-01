import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { Brand, SailsMark } from '@/components/Brand';
import { spacing } from '@/theme';

/** Quienes escuchan el logo: la home vuelve a su estado inicial (planeta, tarjetas y botón Explorar). */
const homeResetListeners = new Set<() => void>();

export function onHomeReset(listener: () => void) {
  homeResetListeners.add(listener);
  return () => {
    homeResetListeners.delete(listener);
  };
}

/** Vuelve a la home (Explorar) desde cualquier pantalla y la deja como recién abierta. */
export function goHome() {
  router.navigate('/');
  homeResetListeners.forEach((listener) => listener());
}

/**
 * Logo de MSAIL que lleva a la home. `compact`: solo las velas (en los encabezados de las pantallas internas,
 * al lado de la campanita, donde el título ocupa el centro).
 */
export function HomeLogo({ size = 16, compact = false }: { size?: number; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('nav.home')}
      hitSlop={8}
      onPress={goHome}
      style={({ hovered }: { hovered?: boolean }) => [compact && { paddingLeft: spacing.md }, hovered && { opacity: 0.8 }]}
    >
      {compact ? <SailsMark size={size} /> : <Brand size={size} />}
    </Pressable>
  );
}
