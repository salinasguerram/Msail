/**
 * Tarjetas de la lista de Eventos: la grande con foto (el evento que muestra el planeta), las filas del resto y los
 * botones «EN VIVO» / «TRACKING» que abren la transmisión o el seguimiento sin entrar al evento.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { EventSummary } from '@/api/events';
import { RegattaArt } from '@/components/HomeCards';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { apiDate, monthLabel } from '@/utils/dates';
import { trackingProvider } from '@/utils/tracking';

/** Agrupa por mes de inicio, respetando el orden que manda la API. */
export function groupByMonth(events: EventSummary[], language: string) {
  const result: { key: string; label: string; items: EventSummary[] }[] = [];
  for (const event of events) {
    const key = event.start_date.slice(0, 7);
    if (result.at(-1)?.key !== key) result.push({ key, label: monthLabel(apiDate(event.start_date), language), items: [] });
    result.at(-1)!.items.push(event);
  }
  return result;
}

function openEvent(event: EventSummary) {
  router.push({ pathname: '/events/[slug]', params: { slug: event.slug } });
}

/** «EN VIVO» con el logo de YouTube: abre la transmisión cargada en el panel, sin entrar al evento. */
function LiveStreamButton({ event }: { event: EventSummary }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('calendar.watchLive', { name: event.name })}
      hitSlop={6}
      onPress={() => Linking.openURL(event.live_stream!)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.badge, (pressed || hovered) && { opacity: 0.85 }]}
    >
      <Ionicons name="logo-youtube" size={14} color="#fff" />
      <Text style={styles.badgeText}>{t('calendar.liveBadge')}</Text>
    </Pressable>
  );
}

/** «TRACKING»: abre el seguimiento de la flota (YB Races, Vakaros...) cargado en el panel, sin entrar al evento. */
function TrackingButton({ event }: { event: EventSummary }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('calendar.watchTracking', { name: event.name, provider: trackingProvider(event.live_tracking!) })}
      hitSlop={6}
      onPress={() => Linking.openURL(event.live_tracking!)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.badge,
        styles.tracking,
        (pressed || hovered) && { opacity: 0.85 },
      ]}
    >
      <Ionicons name="navigate" size={10} color={colors.background} />
      <Text style={[styles.badgeText, styles.trackingText]}>{t('calendar.trackingBadge')}</Text>
    </Pressable>
  );
}

/** Etiqueta roja «EN VIVO» (sin enlace) para las regatas en curso sin transmisión. */
function LiveBadge() {
  const { t } = useTranslation();
  return (
    <View style={styles.liveBadge}>
      <Text style={styles.liveText}>{t('calendar.liveBadge')}</Text>
    </View>
  );
}

/** Tarjeta grande con la foto del evento, el nombre, el lugar y "Ver evento". */
export function HeroEvent({ event }: { event: EventSummary }) {
  const { t } = useTranslation();
  const live = event.status === 'live';
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={event.name}
      onPress={() => openEvent(event)}
      style={({ pressed }) => [styles.hero, pressed && { opacity: 0.9 }]}
    >
      {event.cover ? (
        <Image source={{ uri: event.cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={StyleSheet.absoluteFill}>
          <RegattaArt />
        </View>
      )}
      <View style={styles.heroShade} />
      {event.cover && event.cover_credit ? (
        <Text style={styles.heroCredit} numberOfLines={1}>
          {event.cover_credit}
        </Text>
      ) : null}
      <View style={styles.heroBody}>
        {event.live_stream || event.live_tracking || live ? (
          <View style={styles.heroBadges}>
            {event.live_stream ? <LiveStreamButton event={event} /> : live ? <LiveBadge /> : null}
            {event.live_tracking ? <TrackingButton event={event} /> : null}
          </View>
        ) : null}
        <View style={styles.heroTitleRow}>
          <View style={styles.heroAccent} />
          <Text style={styles.heroTitle} numberOfLines={2}>
            {event.name}
          </Text>
        </View>
        <View style={styles.heroBottom}>
          <View style={styles.heroPlace}>
            <Ionicons name="location-outline" size={16} color="#fff" />
            <Text style={styles.heroPlaceText} numberOfLines={1}>
              {[event.city, event.country_name].filter(Boolean).join(', ')}
            </Text>
          </View>
          <View style={styles.heroButton}>
            <Text style={styles.heroButtonText}>{t('calendar.seeEvent')}</Text>
            <Ionicons name="arrow-forward" size={16} color={colors.background} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** Fechas cortas de la fila: "7–13" / "MAR", o "26–3" / "MAR–ABR" si termina en otro mes. */
export function shortDates(event: Pick<EventSummary, 'start_date' | 'end_date'>, language: string) {
  const start = apiDate(event.start_date);
  const end = event.end_date ? apiDate(event.end_date) : null;
  const shortMonth = (d: Date) => d.toLocaleDateString(language, { month: 'short' }).replace('.', '').toUpperCase();
  const multiDay = end !== null && end.getTime() !== start.getTime();
  const sameMonth = !end || (end.getMonth() === start.getMonth() && end.getFullYear() === start.getFullYear());
  return {
    days: multiDay ? `${start.getDate()}–${end!.getDate()}` : String(start.getDate()),
    month: sameMonth ? shortMonth(start) : `${shortMonth(start)}–${shortMonth(end!)}`,
  };
}

/** Fila de la lista: fecha (o foto con la fecha), nombre, lugar, tipo, clases y organizador. */
export function EventRow({ event, classLabel }: { event: EventSummary; classLabel: (slug: string) => string }) {
  const { t, i18n } = useTranslation();
  const { days, month } = shortDates(event, i18n.language);
  const live = event.status === 'live';
  const classes = event.boat_classes.slice(0, 3).map(classLabel);
  const extra = event.boat_classes.length - classes.length;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openEvent(event)}
      style={({ pressed }) => [styles.row, live && { borderColor: colors.live }, pressed && { opacity: 0.75 }]}
    >
      <View style={styles.dateColumn}>
        {event.cover ? (
          <View style={styles.thumbWrap}>
            <Image source={{ uri: event.cover }} style={styles.thumb} resizeMode="cover" />
            <Text style={styles.thumbDate} numberOfLines={1}>
              {days} {month}
            </Text>
          </View>
        ) : (
          <View style={[styles.date, live && { borderColor: colors.live }]}>
            <Text style={styles.dateDays} numberOfLines={1} adjustsFontSizeToFit>
              {days}
            </Text>
            <Text style={styles.dateMonth} numberOfLines={1} adjustsFontSizeToFit>
              {month}
            </Text>
          </View>
        )}
        {event.live_stream ? <LiveStreamButton event={event} /> : null}
        {event.live_tracking ? <TrackingButton event={event} /> : null}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.titleRow}>
          <Text style={[typography.body, styles.title]} numberOfLines={2}>
            {event.name}
          </Text>
          {live ? <LiveBadge /> : null}
        </View>
        <Text style={typography.caption} numberOfLines={1}>
          {[event.city, event.country_name].filter(Boolean).join(' · ')}
          {!event.end_date ? ` · ${t('calendar.startOnly')}` : ''}
        </Text>
        <View style={styles.tags}>
          <Text style={styles.typeTag}>{t(`calendar.types.${event.event_type}`)}</Text>
          {classes.map((label) => (
            <Text key={label} style={styles.classTag}>
              {label}
            </Text>
          ))}
          {extra > 0 ? <Text style={styles.classTag}>+{extra}</Text> : null}
        </View>
        {event.organizer ? (
          <Text style={typography.caption} numberOfLines={1}>
            {event.organizer}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} style={{ alignSelf: 'center' }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 220,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.35)',
    justifyContent: 'flex-end',
  },
  heroShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,11,24,0.35)' },
  heroBody: { padding: spacing.lg, gap: spacing.sm },
  heroCredit: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.md,
    maxWidth: '70%',
    color: 'rgba(255,255,255,0.8)',
    fontSize: 10,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 4,
  },
  heroBadges: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: spacing.xs },
  heroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroAccent: { width: 4, height: 26, borderRadius: 2, backgroundColor: '#2fd4e0', transform: [{ skewX: '-15deg' }] },
  heroTitle: { flex: 1, color: '#fff', fontFamily: fonts.display, fontSize: 22, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8 },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  heroPlace: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  heroPlaceText: { color: '#fff', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  heroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: '#2fd4e0',
  },
  heroButtonText: { color: colors.background, fontFamily: fonts.heading, fontSize: 14 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.live,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  // Entra en la columna de la fecha (72 px), como «EN VIVO».
  tracking: { backgroundColor: '#2fd4e0', gap: 3, paddingHorizontal: 4 },
  trackingText: { color: colors.background, fontSize: 9, letterSpacing: 0.3 },
  liveBadge: { backgroundColor: colors.live, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  liveText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dateColumn: { alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
  thumbWrap: { width: 72, gap: 4, alignItems: 'center' },
  thumb: { width: 72, height: 56, borderRadius: radius.sm },
  thumbDate: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  date: {
    width: 64,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  dateDays: { color: colors.text, fontWeight: '800', fontSize: 18 },
  dateMonth: { color: colors.primary, fontWeight: '700', fontSize: 11, letterSpacing: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  typeTag: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  classTag: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
