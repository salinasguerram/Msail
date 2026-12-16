/** Mis avisos de Ofertas: en qué está cada uno, cuántos interesados tiene, y publicar uno nuevo. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getMyOffers, type MyOffer } from '@/api/offers';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { StatusBadge } from '@/components/offers/OfferParts';
import { Screen } from '@/components/Screen';
import { colors, radius, spacing, typography } from '@/theme';

export default withAuth(MyOffersScreen);

function MyOffersScreen() {
  const { t } = useTranslation();
  const [offers, setOffers] = useState<MyOffer[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  // Al volver de publicar o editar un aviso.
  useFocusEffect(
    useCallback(() => {
      getMyOffers().then(setOffers).catch(setError);
    }, []),
  );

  if (!offers) {
    return (
      <Screen>
        {error ? (
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Button title={t('offers.publish')} onPress={() => router.push('/offers/form')} />
      {offers.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="pricetags-outline" size={28} color={colors.textMuted} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('offers.mineEmpty')}</Text>
        </Card>
      ) : null}
      {offers.map((offer) => (
        <Pressable
          key={offer.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/offers/mine/[id]', params: { id: String(offer.id) } })}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.kind}>{t(`offers.kinds.${offer.kind}`)}</Text>
            <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={2}>
              {offer.title}
            </Text>
            <StatusBadge offer={offer} />
          </View>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Text style={styles.interests}>{offer.interests_count}</Text>
            <Text style={typography.caption}>{t('offers.interestedShort', { count: offer.interests_count })}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  kind: { color: colors.primary, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  interests: { color: colors.text, fontWeight: '800', fontSize: 20 },
});
