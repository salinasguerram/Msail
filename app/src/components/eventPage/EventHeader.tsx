/**
 * Cabecera de la página de una regata: tipo, estado (en vivo / terminada / faltan N días), nombre, lugar y el botón
 * para seguirla. Es lo único que se ve sin Premium.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { setFollowing, type EventDetail } from '@/api/events';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { colors, radius, spacing, typography } from '@/theme';
import { daysUntil } from '@/utils/dates';

type Props = {
  event: EventDetail;
  /** Se llama con el evento actualizado al seguirlo o dejar de seguirlo. */
  onChange: (event: EventDetail) => void;
};

export function EventHeader({ event, onChange }: Props) {
  const { t } = useTranslation();
  const remaining = daysUntil(event.start_date);
  const statusLabel =
    event.status === 'live'
      ? t('event.live')
      : event.status === 'finished'
        ? t('event.finished')
        : remaining === 0
          ? t('event.today')
          : t('event.inDays', { count: remaining });

  return (
    <Card style={styles.hero}>
      <View style={styles.badges}>
        <Text style={styles.typeTag}>{t(`calendar.types.${event.event_type}`)}</Text>
        <View style={[styles.status, event.status === 'live' && styles.statusLive, event.status === 'finished' && styles.statusDone]}>
          <Text style={[styles.statusText, event.status === 'live' && { color: '#fff' }]}>{statusLabel}</Text>
        </View>
      </View>
      <Text style={styles.name}>{event.name}</Text>
      <Text style={[typography.body, { color: colors.textMuted }]}>{[event.city, event.country_name].filter(Boolean).join(' · ')}</Text>
      <FollowButton event={event} onChange={onChange} />
    </Card>
  );
}

/** Seguir la regata (avisos de cambios, resultados y noticias). Sin sesión, lleva a entrar y vuelve acá. */
function FollowButton({ event, onChange }: Props) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { notify } = useDialogs();
  const [busy, setBusy] = useState(false);
  const following = event.is_following;

  async function toggle() {
    if (!user) {
      router.push({ pathname: '/login', params: { next: `/events/${event.slug}` } });
      return;
    }
    setBusy(true);
    try {
      const result = await setFollowing(event.slug, !following);
      onChange({ ...event, is_following: result.following, followers_count: result.followers_count });
      notify(t(result.following ? 'event.followed' : 'event.unfollowed'));
    } catch (e) {
      notify(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.followRow}>
      <Pressable
        accessibilityRole="button"
        aria-pressed={following}
        disabled={busy}
        onPress={toggle}
        style={({ pressed }) => [styles.follow, following && styles.following, (pressed || busy) && { opacity: 0.7 }]}
      >
        <Ionicons name={following ? 'star' : 'star-outline'} size={18} color={following ? '#fff' : colors.primary} />
        <Text style={[styles.followText, following && { color: '#fff' }]}>{following ? t('event.following') : t('event.follow')}</Text>
      </Pressable>
      <Text style={[typography.caption, { flex: 1 }]}>{following ? t('event.followingHint') : t('event.followHint')}</Text>
    </View>
  );
}

const pill = { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 } as const;

const styles = StyleSheet.create({
  hero: { gap: spacing.sm, paddingVertical: spacing.xl },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  typeTag: { ...pill, color: colors.primary, fontSize: 12, fontWeight: '700', borderWidth: 1, borderColor: colors.primary },
  status: { ...pill, backgroundColor: colors.surfaceRaised },
  statusLive: { backgroundColor: colors.live },
  statusDone: { backgroundColor: colors.background },
  statusText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  name: { ...typography.title, fontSize: 26, lineHeight: 32 },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, flexWrap: 'wrap' },
  follow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  following: { backgroundColor: colors.primary },
  followText: { color: colors.primary, fontWeight: '700' },
});
