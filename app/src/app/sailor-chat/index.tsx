/**
 * Sailor Chat (MSAIL Premium): la sala de contenido de vela. Transmisiones en vivo con fecha, videos y podcasts de
 * canales reales (con su fuente) y los consejos de MSailing. Todo lo carga el equipo desde el panel.
 * Sin Premium se ve la lista con los títulos, con candado: tocar un episodio lleva a hacerse Premium.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { MsailingVideo } from '@/api/msailing';
import { getSailorChat, type Episode, type SailorChatRoom } from '@/api/sailorChat';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PREMIUM, PREMIUM_SOFT, PremiumBadge } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';

type Tab = 'all' | 'live' | 'videos' | 'podcasts' | 'tips';
const TABS: { key: Tab; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'all', icon: 'apps-outline' },
  { key: 'live', icon: 'radio-outline' },
  { key: 'videos', icon: 'play-circle-outline' },
  { key: 'podcasts', icon: 'mic-outline' },
  { key: 'tips', icon: 'bulb-outline' },
];
/** En «Todo» se muestran los primeros de cada grupo; el resto, en su pestaña. */
const PREVIEW = 3;

const goPremium = () => router.push('/premium');

function day(date: string, language: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(language, options);
}

function rangeLabel(episode: Episode, language: string) {
  if (!episode.starts_on) return '';
  const start = day(episode.starts_on, language, { day: 'numeric', month: 'short' });
  if (!episode.ends_on || episode.ends_on === episode.starts_on) return `${start} ${episode.starts_on.slice(0, 4)}`;
  const end = day(episode.ends_on, language, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${start} – ${end}`;
}

export default function SailorChatScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('all');
  const [room, setRoom] = useState<SailorChatRoom | null>(null);
  const [error, setError] = useState<unknown>(null);

  // Se recarga al volver (ej. después de hacerse Premium).
  const fetchRoom = useCallback(() => {
    getSailorChat().then(setRoom).catch(setError);
  }, []);
  useFocusEffect(fetchRoom);

  const locked = room?.premium_locked ?? false;
  const groups: { key: Exclude<Tab, 'all'>; count: number; render: (limit?: number) => React.ReactNode }[] = room
    ? [
        { key: 'live', count: room.live.length, render: (n) => room.live.slice(0, n).map((e) => <LiveRow key={e.id} episode={e} />) },
        { key: 'videos', count: room.videos.length, render: (n) => room.videos.slice(0, n).map((e) => <EpisodeRow key={e.id} episode={e} />) },
        { key: 'podcasts', count: room.podcasts.length, render: (n) => room.podcasts.slice(0, n).map((e) => <EpisodeRow key={e.id} episode={e} />) },
        { key: 'tips', count: room.tips.length, render: (n) => room.tips.slice(0, n).map((v) => <TipRow key={v.id} tip={v} locked={locked} />) },
      ]
    : [];

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name="chatbubbles-outline" size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={styles.title}>{t('sailorChat.title')}</Text>
          <PremiumBadge locked={locked} />
        </View>
      </View>
      <Text style={[typography.body, { color: colors.textMuted }]}>{t('sailorChat.intro')}</Text>

      {locked ? (
        <View style={styles.invite}>
          <Ionicons name="lock-closed" size={20} color={PREMIUM} />
          <View style={{ flex: 1, gap: spacing.sm }}>
            <Text style={[typography.body, { fontWeight: '700' }]}>{t('sailorChat.lockedTitle')}</Text>
            <Text style={typography.caption}>{t('sailorChat.lockedText')}</Text>
            <Button title={t('premium.cta')} onPress={goPremium} />
          </View>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {TABS.map(({ key, icon }) => {
          const active = key === tab;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(key)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Ionicons name={icon} size={16} color={active ? '#fff' : colors.textMuted} />
              <Text style={[styles.tabText, active && { color: '#fff' }]}>{t(`sailorChat.tabs.${key}`)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {error ? (
        <Card style={{ alignItems: 'center' }}>
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
          <Button
            title={t('profile.retry')}
            variant="ghost"
            onPress={() => {
              setError(null);
              fetchRoom();
            }}
          />
        </Card>
      ) : !room ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      ) : (
        groups
          // En «Todo» se saltean los grupos vacíos; en su pestaña se avisa que no hay nada.
          .filter((g) => (tab === 'all' ? g.count > 0 : g.key === tab))
          .map((group) => (
            <View key={group.key} style={{ gap: spacing.sm }}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{t(`sailorChat.tabs.${group.key}`)}</Text>
                {tab === 'all' && group.count > PREVIEW ? (
                  <Pressable accessibilityRole="button" onPress={() => setTab(group.key)} hitSlop={8}>
                    <Text style={styles.more}>{t('sailorChat.seeAll', { count: group.count })}</Text>
                  </Pressable>
                ) : null}
              </View>
              {group.count ? (
                group.render(tab === 'all' ? PREVIEW : undefined)
              ) : (
                <Text style={typography.caption}>{t(`sailorChat.empty.${group.key}`)}</Text>
              )}
            </View>
          ))
      )}

      {room && !locked ? <Text style={styles.note}>{t('sailorChat.sourcesNote')}</Text> : null}
    </Screen>
  );
}

function open(episode: Episode) {
  if (episode.locked || !episode.url) return goPremium();
  return Linking.openURL(episode.url);
}

function LiveRow({ episode }: { episode: Episode }) {
  const { t, i18n } = useTranslation();
  const starts = episode.starts_on ?? '';
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => open(episode)}
      style={({ pressed }) => [styles.row, episode.live_now && styles.rowLive, pressed && { opacity: 0.75 }]}
    >
      <View style={styles.dateBox}>
        <Text style={styles.dateDay}>{starts ? day(starts, i18n.language, { day: 'numeric' }) : '–'}</Text>
        <Text style={styles.dateMonth}>{starts ? day(starts, i18n.language, { month: 'short' }) : ''}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {episode.live_now ? (
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>{t('sailorChat.liveNow')}</Text>
          </View>
        ) : null}
        <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={2}>
          {episode.title}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {[episode.source, rangeLabel(episode, i18n.language)].filter(Boolean).join(' · ')}
        </Text>
        {!episode.locked && episode.info_url ? (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(episode.info_url)} hitSlop={6}>
            <Text style={styles.more}>{t('sailorChat.moreInfo')}</Text>
          </Pressable>
        ) : null}
      </View>
      <Ionicons name={episode.locked ? 'lock-closed' : 'tv-outline'} size={20} color={episode.locked ? PREMIUM : colors.primary} />
    </Pressable>
  );
}

function EpisodeRow({ episode }: { episode: Episode }) {
  const { t, i18n } = useTranslation();
  const podcast = episode.kind === 'podcast';
  const meta = [
    episode.source,
    episode.published_on ? day(episode.published_on, i18n.language, { day: 'numeric', month: 'short' }) : null,
    episode.duration_min ? t('sailorChat.minutes', { count: episode.duration_min }) : null,
    episode.language !== i18n.language.slice(0, 2) ? t(`sailorChat.lang.${episode.language}`) : null,
  ].filter(Boolean);
  return (
    <Pressable accessibilityRole="link" onPress={() => open(episode)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <View style={[styles.thumb, podcast ? styles.thumbSquare : styles.thumbWide]}>
        {episode.image ? <Image source={{ uri: episode.image }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        <View style={styles.thumbIcon}>
          <Ionicons name={episode.locked ? 'lock-closed' : podcast ? 'headset' : 'play'} size={16} color="#fff" />
        </View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={2}>
          {episode.title}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {meta.join(' · ')}
        </Text>
        {episode.description ? (
          <Text style={[typography.caption, { color: colors.textMuted }]} numberOfLines={2}>
            {episode.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function TipRow({ tip, locked }: { tip: MsailingVideo; locked: boolean }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => (locked ? goPremium() : router.push({ pathname: '/learn/[id]', params: { id: String(tip.id) } }))}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}
    >
      <View style={[styles.thumb, styles.thumbSquare, { alignItems: 'center', justifyContent: 'center' }]}>
        <Ionicons name={locked || tip.locked ? 'lock-closed' : 'bulb'} size={22} color={locked || tip.locked ? PREMIUM : colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={2}>
          {tip.title}
        </Text>
        {tip.description ? (
          <Text style={typography.caption} numberOfLines={2}>
            {tip.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  title: { color: colors.text, fontFamily: fonts.heading, fontSize: 26 },
  invite: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: PREMIUM,
    backgroundColor: PREMIUM_SOFT,
  },
  tabs: { gap: spacing.sm, paddingVertical: spacing.xs },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  tabActive: { backgroundColor: colors.primary },
  tabText: { color: colors.textMuted, fontWeight: '700', fontSize: 13 },
  groupHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.sm },
  groupTitle: { color: colors.text, fontFamily: fonts.heading, fontSize: 18 },
  more: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  rowLive: { borderWidth: 1, borderColor: colors.danger },
  dateBox: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  dateDay: { color: colors.text, fontFamily: fonts.heading, fontSize: 20, lineHeight: 22 },
  dateMonth: { color: colors.primary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  liveText: { color: colors.danger, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  thumb: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  thumbWide: { width: 112, aspectRatio: 16 / 9 },
  thumbSquare: { width: 64, height: 64 },
  thumbIcon: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5,11,24,0.7)',
  },
  note: { ...typography.caption, color: colors.textMuted, textAlign: 'center', marginTop: spacing.md },
});
