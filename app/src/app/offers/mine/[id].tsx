/**
 * Uno de mis avisos: en qué está (por aprobar, publicado, vencido…), los interesados con su mensaje y su email, las
 * fotos, y editar, cerrar o reabrir, renovar o borrar.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  deleteOffer,
  deleteOfferPhoto,
  getMyOffer,
  getOfferInterests,
  renewOffer,
  updateOffer,
  uploadOfferPhoto,
  type MyOffer,
  type OfferInterest,
} from '@/api/offers';
import { pickImage } from '@/api/photos';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { offerState, StatusBadge } from '@/components/offers/OfferParts';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';

const MAX_PHOTOS = 8;

export default withAuth(MyOfferScreen);

function MyOfferScreen() {
  const { t, i18n } = useTranslation();
  const { confirm, notify } = useDialogs();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [offer, setOffer] = useState<MyOffer | null>(null);
  const [interests, setInterests] = useState<OfferInterest[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getMyOffer(id)
        .then((data) => {
          setOffer(data);
          getOfferInterests(data.id).then(setInterests).catch(() => {});
        })
        .catch(setError);
    }, [id]),
  );

  if (!offer) {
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

  const state = offerState(offer);
  const day = (value: string | null) => (value ? new Date(value).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) : '');

  async function run(action: () => Promise<MyOffer>, done: string) {
    setBusy(true);
    try {
      setOffer(await action());
      notify(done);
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({ title: t('offers.deleteConfirm'), message: t('offers.deleteHint'), confirmLabel: t('offers.delete'), destructive: true });
    if (!ok || !offer) return;
    try {
      await deleteOffer(offer.id);
      notify(t('offers.deleted'));
      router.back();
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  }

  const notice =
    state === 'pending'
      ? { color: colors.warning, text: t('offers.pendingText') }
      : state === 'approved'
        ? { color: colors.success, text: t('offers.publishedUntil', { date: day(offer.expires_at) }) }
        : state === 'expired'
          ? { color: colors.textMuted, text: t('offers.expiredText') }
          : state === 'closed'
            ? { color: colors.textMuted, text: t('offers.closedText') }
            : { color: colors.danger, text: offer.review_note || t('store.contactUs') };

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <Text style={styles.kind}>{t(`offers.kinds.${offer.kind}`)}</Text>
        <Text style={styles.title}>{offer.title}</Text>
        <StatusBadge offer={offer} />
      </View>

      <Card style={{ gap: spacing.sm, borderColor: notice.color }}>
        <Text style={typography.body}>{notice.text}</Text>
        {offer.can_renew ? (
          <Button title={t('offers.renew')} loading={busy} onPress={() => run(() => renewOffer(offer.id), t('offers.renewed'))} />
        ) : null}
      </Card>

      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button title={t('offers.edit')} variant="secondary" onPress={() => router.push({ pathname: '/offers/form', params: { id: String(offer.id) } })} />
        </View>
        {offer.is_visible ? (
          <View style={{ flex: 1 }}>
            <Button title={t('offers.viewPublic')} variant="secondary" onPress={() => router.push({ pathname: '/offers/[id]', params: { id: String(offer.id) } })} />
          </View>
        ) : null}
      </View>

      <Card style={{ gap: spacing.md }}>
        <Text style={[typography.body, { fontWeight: '700' }]}>{t('offers.interestsTitle', { count: interests.length })}</Text>
        {interests.length === 0 ? <Text style={typography.caption}>{t('offers.interestsEmpty')}</Text> : null}
        {interests.map((interest) => (
          <View key={interest.id} style={styles.interest}>
            <View style={styles.interestHeader}>
              <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{interest.name}</Text>
              <Text style={typography.caption}>{day(interest.updated_at)}</Text>
            </View>
            <Text style={typography.body}>{interest.message}</Text>
            <Pressable
              accessibilityRole="link"
              onPress={() => Linking.openURL(`mailto:${interest.email}?subject=${encodeURIComponent(offer.title)}`)}
              style={styles.reply}
            >
              <Ionicons name="mail-outline" size={16} color={colors.primary} />
              <Text style={styles.link}>{t('offers.replyTo', { email: interest.email })}</Text>
            </Pressable>
          </View>
        ))}
      </Card>

      <PhotosEditor offer={offer} onChange={setOffer} />

      {offer.status === 'approved' ? (
        offer.is_active ? (
          <Button title={t('offers.close')} variant="secondary" loading={busy} onPress={() => run(() => updateOffer(offer.id, { is_active: false }), t('offers.closed'))} />
        ) : (
          <Button title={t('offers.reopen')} variant="secondary" loading={busy} onPress={() => run(() => updateOffer(offer.id, { is_active: true }), t('offers.reopened'))} />
        )
      ) : null}
      <Button title={t('offers.delete')} variant="ghost" onPress={remove} />
    </Screen>
  );
}

function PhotosEditor({ offer, onChange }: { offer: MyOffer; onChange: (offer: MyOffer) => void }) {
  const { t } = useTranslation();
  const { confirm, notify } = useDialogs();
  const [busy, setBusy] = useState(false);

  async function add() {
    const asset = await pickImage();
    if (!asset) return;
    setBusy(true);
    try {
      const photo = await uploadOfferPhoto(offer.id, asset);
      onChange({ ...offer, photos: [...offer.photos, photo] });
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove(photoId: number) {
    const ok = await confirm({ title: t('myService.photoRemove'), confirmLabel: t('myService.photoRemoveConfirm'), destructive: true });
    if (!ok) return;
    try {
      await deleteOfferPhoto(offer.id, photoId);
      onChange({ ...offer, photos: offer.photos.filter((p) => p.id !== photoId) });
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.interestHeader}>
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{t('offers.photos')}</Text>
        <Text style={typography.caption}>
          {offer.photos.length}/{MAX_PHOTOS}
        </Text>
      </View>
      <Text style={typography.caption}>{t(offer.kind === 'boat' ? 'offers.photosHintBoat' : 'offers.photosHint')}</Text>
      <View style={styles.grid}>
        {offer.photos.map((photo) => (
          <View key={photo.id}>
            <Image source={{ uri: photo.image }} style={styles.photo} />
            <Pressable accessibilityRole="button" accessibilityLabel={t('myService.photoRemove')} onPress={() => remove(photo.id)} style={styles.photoRemove} hitSlop={6}>
              <Ionicons name="close" size={14} color={colors.text} />
            </Pressable>
          </View>
        ))}
        {offer.photos.length < MAX_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('myService.photoAdd')}
            onPress={add}
            disabled={busy}
            style={({ pressed }) => [styles.photo, styles.photoAdd, pressed && { opacity: 0.7 }]}
          >
            {busy ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="add" size={26} color={colors.primary} />}
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  kind: { color: colors.primary, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  interest: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  interestHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reply: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: { width: 96, height: 96, borderRadius: radius.sm },
  photoAdd: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary },
  photoRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
