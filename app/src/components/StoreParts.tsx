import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Platform, StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';

import type { OrderStatus, StoreCategory } from '@/api/store';
import { colors, radius } from '@/theme';
import { formatMoney } from '@/utils/marinaRates';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const CATEGORY_ICONS: Record<StoreCategory, IconName> = {
  sails: 'boat-outline',
  rigging: 'git-network-outline',
  hardware: 'hardware-chip-outline',
  apparel: 'shirt-outline',
  electronics: 'compass-outline',
  safety: 'medkit-outline',
  spares: 'construct-outline',
  other: 'cube-outline',
};

/** Precio en la moneda de la tienda ("US$ 690"). */
export function useMoney() {
  const { i18n } = useTranslation();
  return (amount: string | number, currency: string) => formatMoney(Number(amount), currency, i18n.language);
}

/** Abre el pago o la página de Stripe: en la web en la misma pestaña (vuelve sola a la app); en el celular, en el navegador. */
export function openExternal(url: string) {
  if (Platform.OS === 'web') window.location.assign(url);
  else Linking.openURL(url);
}

/** Foto del producto o, si no tiene, el ícono de su categoría. */
export function ProductImage({
  uri,
  category,
  style,
  iconSize = 36,
}: {
  uri: string | null;
  category: StoreCategory;
  style?: StyleProp<ImageStyle & ViewStyle>;
  iconSize?: number;
}) {
  if (uri) return <Image source={{ uri }} style={[styles.image, style as StyleProp<ImageStyle>]} resizeMode="cover" />;
  return (
    <View style={[styles.image, styles.placeholder, style as StyleProp<ViewStyle>]}>
      <Ionicons name={CATEGORY_ICONS[category]} size={iconSize} color={colors.primary} />
    </View>
  );
}

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: colors.textMuted,
  paid: colors.warning,
  shipped: colors.primary,
  delivered: colors.success,
  canceled: colors.textMuted,
  refunded: colors.danger,
};

export function OrderStatusBadge({ status, role }: { status: OrderStatus; role: 'buyer' | 'seller' }) {
  const { t } = useTranslation();
  const color = STATUS_COLORS[status];
  // Para el vendedor, «Pagado» es «Para enviar».
  const label = role === 'seller' && status === 'paid' ? t('store.status.toShip') : t(`store.status.${status}`);
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surfaceRaised, borderRadius: radius.md },
  placeholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 12, fontWeight: '700' },
});
