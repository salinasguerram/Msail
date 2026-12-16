/**
 * Un aviso de Ofertas: fotos, datos y descripción, y «Me interesa» para escribirle a quien lo publicó (le llega un
 * aviso y un email para responder directo; su email no se muestra). El «…» lo reporta o bloquea a esa persona.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import type { EventMedia } from '@/api/events';
import { getOffer, OFFER_ICONS, sendInterest, type OfferDetail } from '@/api/offers';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage, fieldErrors } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { EventGallery } from '@/components/EventGallery';
import { ModerationMenu } from '@/components/Moderation';
import { dateLabel, priceLabel } from '@/components/offers/OfferParts';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { colors, fonts, spacing, typography } from '@/theme';
import { goBack } from '@/utils/navigation';

export default function OfferScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [offer, setOffer] = useState<OfferDetail | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    getOffer(id).then(setOffer).catch(setError);
  }, [id]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: offer ? t(`offers.kinds.${offer.kind}`) : t('offers.title'),
      headerRight: offer ? () => <ModerationMenu userId={offer.author_id} name={offer.author} reviewId={offer.id} reviewType="offer" onBlocked={() => goBack('/offers')} /> : undefined,
    });
  }, [navigation, offer, t]);

  if (!offer) {
    return (
      <Screen>
        {error ? (
          <Card style={{ alignItems: 'center', gap: spacing.sm }}>
            <Text style={[typography.body, { textAlign: 'center' }]}>
              {error instanceof ApiError && error.status === 404 ? t('offers.notFound') : errorMessage(error, t)}
            </Text>
            <Button title={t('offers.backToList')} variant="ghost" onPress={() => router.navigate('/offers')} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
        )}
      </Screen>
    );
  }

  const photos: EventMedia[] = offer.photos.map((p) => ({ id: p.id, image: p.image, thumbnail: p.image, kind: 'photo', video: null, caption: '', credit: '' }));
  const when = dateLabel(offer.date, i18n.language);
  const facts = [
    { icon: 'location-outline' as const, text: `${offer.city}, ${offer.country_name}` },
    offer.boat_class ? { icon: 'boat-outline' as const, text: offer.boat_class } : null,
    when ? { icon: 'calendar-outline' as const, text: t(`offers.dateLabel.${offer.kind}`, { date: when }) } : null,
    { icon: 'person-outline' as const, text: t('offers.postedBy', { name: offer.author }) },
  ].filter((f) => f !== null);

  return (
    <Screen>
      {photos.length ? <EventGallery media={photos} /> : null}

      <View style={{ gap: spacing.xs }}>
        <View style={styles.kindRow}>
          <Ionicons name={OFFER_ICONS[offer.kind]} size={16} color={colors.primary} />
          <Text style={styles.kind}>{t(`offers.kinds.${offer.kind}`)}</Text>
        </View>
        <Text style={styles.title}>{offer.title}</Text>
        <Text style={styles.price}>{priceLabel(offer, t, i18n.language)}</Text>
      </View>

      <Card style={{ gap: spacing.sm }}>
        {facts.map((fact) => (
          <View key={fact.icon} style={styles.fact}>
            <Ionicons name={fact.icon} size={17} color={colors.textMuted} />
            <Text style={[typography.body, { flex: 1 }]}>{fact.text}</Text>
          </View>
        ))}
      </Card>

      <Text style={typography.body}>{offer.description}</Text>

      {offer.is_mine ? (
        <Card style={{ gap: spacing.sm }}>
          <Text style={typography.caption}>{t('offers.isMine')}</Text>
          <Button title={t('offers.manage')} variant="secondary" onPress={() => router.push({ pathname: '/offers/mine/[id]', params: { id: String(offer.id) } })} />
        </Card>
      ) : (
        <InterestBox offer={offer} onSent={(mine) => setOffer({ ...offer, my_interest: mine })} />
      )}
      <Text style={[typography.caption, { textAlign: 'center' }]}>{t('offers.safety')}</Text>
    </Screen>
  );
}

/** «Me interesa»: el mensaje a quien publicó. Si ya escribí, muestra mi mensaje y deja mandar otro. */
function InterestBox({ offer, onSent }: { offer: OfferDetail; onSent: (mine: OfferDetail['my_interest']) => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { notify } = useDialogs();
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <Button
        title={t('offers.interested')}
        onPress={() => router.push({ pathname: '/login', params: { next: `/offers/${offer.id}` } })}
      />
    );
  }

  async function send() {
    setBusy(true);
    setFieldError(undefined);
    try {
      onSent(await sendInterest(offer.id, message));
      setWriting(false);
      setMessage('');
      notify(t('offers.interestSent'));
    } catch (e) {
      const fields = fieldErrors(e) as Record<string, string> | null;
      if (fields?.message) setFieldError(fields.message);
      else notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!writing) {
    return (
      <View style={{ gap: spacing.sm }}>
        {offer.my_interest ? (
          <Card style={{ gap: spacing.xs }}>
            <Text style={[typography.body, { fontWeight: '700' }]}>{t('offers.youWrote')}</Text>
            <Text style={typography.body}>{offer.my_interest.message}</Text>
            <Text style={typography.caption}>{t('offers.replyByEmail')}</Text>
          </Card>
        ) : null}
        <Button title={offer.my_interest ? t('offers.writeAgain') : t('offers.interested')} variant={offer.my_interest ? 'secondary' : 'primary'} onPress={() => setWriting(true)} />
      </View>
    );
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <TextField
        label={t('offers.messageLabel', { name: offer.author })}
        value={message}
        onChangeText={setMessage}
        placeholder={t(`offers.messagePlaceholder.${offer.kind}`)}
        multiline
        maxLength={1000}
        error={fieldError}
        style={{ minHeight: 110, paddingTop: spacing.md, textAlignVertical: 'top' }}
      />
      <Text style={typography.caption}>{t('offers.messageHint')}</Text>
      <Button title={t('offers.send')} onPress={send} loading={busy} disabled={message.trim().length < 10} />
      <Button title={t('store.cancel')} variant="ghost" onPress={() => setWriting(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kind: { color: colors.primary, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  price: { color: colors.text, fontWeight: '800', fontSize: 20 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
