/**
 * Mi servicio (Publicar servicio): el profesional publica su ficha (la aprueba el equipo), la edita, sube su logo y
 * fotos de trabajos, y entra a los pedidos de presupuesto que recibe.
 *
 * El formulario está en components/professionals/ServiceForm.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { pickImage } from '@/api/photos';
import {
  deleteMyLogo,
  deleteMyPhoto,
  getMyProfessional,
  getReceivedQuotes,
  uploadMyLogo,
  uploadMyPhoto,
  type MyProfessional,
} from '@/api/professionals';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { PublishIntro, ServiceForm } from '@/components/professionals/ServiceForm';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { initialsOf } from '@/utils/text';

const MAX_PHOTOS = 12;

export default withAuth(MyServiceScreen);

function MyServiceScreen() {
  const { t } = useTranslation();
  // undefined = cargando; null = todavía no publicó.
  const [pro, setPro] = useState<MyProfessional | null | undefined>(undefined);
  const [openQuotes, setOpenQuotes] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    getMyProfessional()
      .then((data) => {
        setPro(data);
        if (data) {
          getReceivedQuotes()
            .then((page) => setOpenQuotes(page.results.filter((q) => q.status === 'sent' || q.status === 'pending').length))
            .catch(() => {});
        }
      })
      .catch(setError);
  }, []);
  // Al volver de responder pedidos.
  useFocusEffect(load);

  if (error && pro === undefined) {
    return (
      <Screen>
        <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
      </Screen>
    );
  }
  if (pro === undefined) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      </Screen>
    );
  }
  if (pro === null || editing) {
    return (
      <Screen>
        {pro === null ? <PublishIntro /> : null}
        <ServiceForm
          professional={pro}
          onSaved={(data) => {
            setPro(data);
            setEditing(false);
          }}
          onCancel={pro ? () => setEditing(false) : undefined}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <LogoPicker pro={pro} onChange={setPro} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{pro.name}</Text>
          <Text style={typography.caption}>{[pro.city, pro.country_name].filter(Boolean).join(', ')}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => setEditing(true)} hitSlop={8}>
          <Text style={styles.link}>{t('myService.edit')}</Text>
        </Pressable>
      </View>

      <StatusNotice pro={pro} />

      <LinkRow
        icon="chatbox-ellipses-outline"
        label={t('myService.quotesTitle')}
        badge={openQuotes}
        onPress={() => router.push('/professionals/mine/quotes')}
      />
      {pro.is_published ? (
        <LinkRow
          icon="eye-outline"
          label={t('myService.viewPublic')}
          onPress={() => router.push({ pathname: '/professionals/[slug]', params: { slug: pro.slug } })}
        />
      ) : null}

      <PhotosEditor pro={pro} onChange={setPro} />
    </Screen>
  );
}

/** En qué está la revisión del equipo y si aparece en el planeta. */
function StatusNotice({ pro }: { pro: MyProfessional }) {
  const { t } = useTranslation();
  const map = pro.on_map ? t('myService.onMap') : t('myService.notOnMap');
  if (pro.status === 'pending') {
    const later = pro.on_map ? t('myService.onMapLater') : t('myService.notOnMap');
    return <Notice icon="time-outline" color={colors.warning} title={t('myService.pendingTitle')} text={`${t('myService.pendingText')} ${later}`} />;
  }
  if (pro.status === 'rejected' || pro.status === 'suspended') {
    return (
      <Notice
        icon="alert-circle-outline"
        color={colors.danger}
        title={t(pro.status === 'rejected' ? 'myService.rejectedTitle' : 'myService.suspendedTitle')}
        text={pro.review_note || t('store.contactUs')}
      />
    );
  }
  return <Notice icon="checkmark-circle" color={colors.success} title={t('myService.approvedTitle')} text={map} />;
}

function Notice({ icon, color, title, text }: { icon: 'time-outline' | 'alert-circle-outline' | 'checkmark-circle'; color: string; title: string; text: string }) {
  return (
    <Card style={{ gap: spacing.xs, borderColor: color }}>
      <View style={styles.row}>
        <Ionicons name={icon} size={22} color={color} />
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{title}</Text>
      </View>
      <Text style={typography.caption}>{text}</Text>
    </Card>
  );
}

function LinkRow({ icon, label, badge, onPress }: { icon: 'chatbox-ellipses-outline' | 'eye-outline'; label: string; badge?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text style={[styles.link, { flex: 1 }]}>{label}</Text>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

/** El logo o foto de perfil: tocarlo lo cambia; si ya tiene, se puede sacar. */
function LogoPicker({ pro, onChange }: { pro: MyProfessional; onChange: (pro: MyProfessional) => void }) {
  const { t } = useTranslation();
  const { confirm, notify } = useDialogs();
  const [busy, setBusy] = useState(false);

  async function change() {
    if (pro.logo) {
      const remove = await confirm({ title: t('myService.logoTitle'), confirmLabel: t('myService.logoRemove'), destructive: true, message: t('myService.logoRemoveHint') });
      if (remove) {
        onChange(await deleteMyLogo());
        return;
      }
    }
    const asset = await pickImage({ square: true });
    if (!asset) return;
    setBusy(true);
    try {
      onChange(await uploadMyLogo(asset));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('myService.logoTitle')} onPress={change}>
      {pro.logo ? (
        <Image source={{ uri: pro.logo }} style={styles.logo} />
      ) : (
        <View style={[styles.logo, styles.logoEmpty]}>
          <Text style={styles.initials}>{initialsOf(pro.name)}</Text>
        </View>
      )}
      <View style={styles.logoEdit}>
        {busy ? <ActivityIndicator size="small" color={colors.text} /> : <Ionicons name="camera" size={14} color={colors.text} />}
      </View>
    </Pressable>
  );
}

/** Fotos de trabajos: se ven en la ficha. */
function PhotosEditor({ pro, onChange }: { pro: MyProfessional; onChange: (pro: MyProfessional) => void }) {
  const { t } = useTranslation();
  const { confirm, notify } = useDialogs();
  const [busy, setBusy] = useState(false);

  async function add() {
    const asset = await pickImage();
    if (!asset) return;
    setBusy(true);
    try {
      const photo = await uploadMyPhoto(asset);
      onChange({ ...pro, photos: [...pro.photos, photo] });
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    const ok = await confirm({ title: t('myService.photoRemove'), confirmLabel: t('myService.photoRemoveConfirm'), destructive: true });
    if (!ok) return;
    try {
      await deleteMyPhoto(id);
      onChange({ ...pro, photos: pro.photos.filter((p) => p.id !== id) });
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.row}>
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{t('myService.photosTitle')}</Text>
        <Text style={typography.caption}>
          {pro.photos.length}/{MAX_PHOTOS}
        </Text>
      </View>
      <Text style={typography.caption}>{t('myService.photosHint')}</Text>
      <View style={styles.grid}>
        {pro.photos.map((photo) => (
          <View key={photo.id}>
            <Image source={{ uri: photo.thumbnail || photo.image }} style={styles.photo} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('myService.photoRemove')}
              onPress={() => remove(photo.id)}
              style={styles.photoRemove}
              hitSlop={6}
            >
              <Ionicons name="close" size={14} color={colors.text} />
            </Pressable>
          </View>
        ))}
        {pro.photos.length < MAX_PHOTOS ? (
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
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  logo: { width: 64, height: 64, borderRadius: 32 },
  logoEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  initials: { color: colors.text, fontWeight: '800', fontSize: 20 },
  logoEdit: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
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
