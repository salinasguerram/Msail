/**
 * Página de una sección del inicio (Navegación, Sailor Chat u Ofertas): qué va a incluir, marcado «Próximamente»
 * mientras no tenga contenido. Si es de pago, muestra qué trae MSAIL Premium y el botón para suscribirse (el precio
 * es el del plan cargado en el panel). La lista de secciones está en components/sections/hubs.ts.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { getPremium, type PremiumPlan } from '@/api/premium';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PREMIUM, PREMIUM_SOFT, PremiumBadge } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { hubByKey, type Hub } from '@/components/sections/hubs';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/marinaRates';

export default function HubScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { key } = useLocalSearchParams<{ key: string }>();
  const hub = hubByKey(key);

  useEffect(() => {
    if (hub) navigation.setOptions({ title: t(hub.title) });
  }, [navigation, hub, t]);

  if (!hub) {
    return (
      <Screen>
        <Text style={[typography.body, { textAlign: 'center' }]}>{t('hubs.notFound')}</Text>
      </Screen>
    );
  }
  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name={hub.icon} size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={styles.title}>{t(hub.title)}</Text>
          {hub.premium ? <PremiumBadge /> : <Text style={styles.free}>{t('hubs.free')}</Text>}
        </View>
      </View>
      <Text style={[typography.body, { color: colors.textMuted }]}>{t(hub.intro)}</Text>

      <View style={{ gap: spacing.sm }}>
        {hub.items.map((item) => (
          <View key={item.key} style={styles.item}>
            <Ionicons name={item.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[typography.body, { fontWeight: '700' }]}>{t(item.title)}</Text>
              <Text style={typography.caption}>{t(item.text)}</Text>
            </View>
            <Text style={styles.soon}>{t('hubs.soon')}</Text>
          </View>
        ))}
      </View>

      {hub.premium ? <PremiumOffer hub={hub} /> : null}
    </Screen>
  );
}

/** Qué trae Premium para esta sección y el botón para suscribirse (o, si ya es Premium, que ya lo tiene). */
function PremiumOffer({ hub }: { hub: Hub }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [plan, setPlan] = useState<PremiumPlan | null>(null);

  useEffect(() => {
    getPremium()
      .then((info) => setPlan(info.plans.find((p) => p.is_highlighted) ?? info.plans[0] ?? null))
      .catch(() => {});
  }, []);

  if (user?.is_premium) {
    return (
      <Card style={{ ...styles.offer, gap: spacing.xs }}>
        <Text style={[typography.body, { fontWeight: '700', color: PREMIUM }]}>{t('premium.youArePremium')}</Text>
        <Text style={typography.caption}>{t('hubs.premiumHave')}</Text>
      </Card>
    );
  }

  const price = plan ? `${formatMoney(plan.price, plan.currency, i18n.language)} / ${t(`premium.per.${plan.interval}`)}` : null;
  return (
    <Card style={styles.offer}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Ionicons name="star" size={18} color={PREMIUM} />
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{t('hubs.premiumTitle')}</Text>
        {price ? <Text style={styles.price}>{price}</Text> : null}
      </View>
      <Text style={typography.caption}>{t('hubs.premiumText', { section: t(hub.title) })}</Text>
      <Button title={t('hubs.subscribe')} onPress={() => router.push('/premium')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(47,140,255,0.12)',
  },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  free: { color: colors.success, fontSize: 12, fontWeight: '700' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  soon: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  offer: { gap: spacing.md, borderColor: PREMIUM, backgroundColor: PREMIUM_SOFT },
  price: { color: PREMIUM, fontWeight: '800', fontSize: 15 },
});
