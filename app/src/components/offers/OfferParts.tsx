/** Piezas de Ofertas que usan la lista, el detalle y mis avisos: la fila de un aviso, el precio y el estado. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { OFFER_ICONS, type MyOffer, type OfferSummary } from '@/api/offers';
import { colors, radius, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/marinaRates';

/** «€ 14.500», «A convenir» (trabajos y proyectos) o «Sin costo» (salidas). */
export function priceLabel(offer: Pick<OfferSummary, 'price' | 'currency' | 'kind'>, t: TFunction, language: string) {
  if (offer.price !== null && Number(offer.price) > 0) return formatMoney(Number(offer.price), offer.currency, language);
  if (offer.price !== null) return t('offers.free');
  return t('offers.toAgree');
}

export function dateLabel(date: string | null, language: string) {
  return date ? new Date(`${date}T12:00:00`).toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
}

/** Un aviso en la lista: foto (o ícono del tipo), título, dónde y precio. */
export function OfferRow({ offer, onPress }: { offer: OfferSummary; onPress?: () => void }) {
  const { t, i18n } = useTranslation();
  const open = onPress ?? (() => router.push({ pathname: '/offers/[id]', params: { id: String(offer.id) } }));
  const when = dateLabel(offer.date, i18n.language);
  return (
    <Pressable accessibilityRole="link" onPress={open} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      {offer.cover ? (
        <Image source={{ uri: offer.cover }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.coverEmpty]}>
          <Ionicons name={OFFER_ICONS[offer.kind]} size={28} color={colors.primary} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.kind}>{t(`offers.kinds.${offer.kind}`)}</Text>
        <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={2}>
          {offer.title}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {[offer.boat_class, `${offer.city}, ${offer.country_name}`, when].filter(Boolean).join(' · ')}
        </Text>
        <Text style={styles.price}>{priceLabel(offer, t, i18n.language)}</Text>
      </View>
    </Pressable>
  );
}

const STATUS_COLORS = {
  pending: colors.warning,
  approved: colors.success,
  rejected: colors.danger,
  hidden: colors.danger,
  closed: colors.textMuted,
  expired: colors.textMuted,
};

/** En qué está mi aviso: por aprobar, publicado, cerrado, vencido, rechazado u ocultado. */
export function offerState(offer: MyOffer): keyof typeof STATUS_COLORS {
  if (offer.status !== 'approved') return offer.status;
  if (!offer.is_active) return 'closed';
  if (offer.is_expired) return 'expired';
  return 'approved';
}

export function StatusBadge({ offer }: { offer: MyOffer }) {
  const { t } = useTranslation();
  const state = offerState(offer);
  return (
    <View style={[styles.status, { borderColor: STATUS_COLORS[state] }]}>
      <Text style={[styles.statusText, { color: STATUS_COLORS[state] }]}>{t(`offers.status.${state}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cover: { width: 92, height: 92, borderRadius: radius.sm },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(47,140,255,0.12)' },
  kind: { color: colors.primary, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  price: { color: colors.text, fontWeight: '800', fontSize: 15, marginTop: 2 },
  status: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontSize: 12, fontWeight: '700' },
});
