/**
 * Tarjetas con los datos de una regata: fechas, inscripción, lugar, «En el agua», organizador, categorías y la
 * descripción.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { EventDetail } from '@/api/events';
import { className, useBoatClasses } from '@/api/useBoatClasses';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EventWaters } from '@/components/seamap/EventWaters';
import { colors, radius, spacing, typography } from '@/theme';
import { apiDate, daysUntil } from '@/utils/dates';
import { trackingProvider } from '@/utils/tracking';

type EventProp = { event: EventDetail };

/** Con la regata a esta cantidad de días (o menos) ya tiene sentido mirar el pronóstico. */
const FORECAST_DAYS = 7;

/** «Sáb, 7 de marzo de 2027», en el idioma de la app. */
function useLongDate() {
  const { i18n } = useTranslation();
  return (value: string) =>
    apiDate(value).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

export const hasPlace = (event: EventDetail) => event.latitude !== null && event.longitude !== null;

/** Inicio y fin (o solo la largada, en las oceánicas), con el pronóstico si la regata está cerca o en curso. */
export function EventDates({ event }: EventProp) {
  const { t } = useTranslation();
  const longDate = useLongDate();
  const soon = event.status === 'live' || (event.status === 'upcoming' && daysUntil(event.start_date) <= FORECAST_DAYS);
  return (
    <Card>
      <Text style={typography.label}>{t('event.dates')}</Text>
      {hasPlace(event) && soon ? (
        <Button
          title={t('weather.seeForecast')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/weather', params: { place: `event:${event.slug}` } })}
        />
      ) : null}
      {event.end_date ? (
        <>
          <InfoRow icon="calendar-outline" label={t('event.start')} value={longDate(event.start_date)} />
          <InfoRow icon="flag-outline" label={t('event.end')} value={longDate(event.end_date)} />
          {event.duration_days ? <Text style={typography.caption}>{t('event.days', { count: event.duration_days })}</Text> : null}
        </>
      ) : (
        <InfoRow icon="flag-outline" label={t('event.startOnly')} value={longDate(event.start_date)} />
      )}
    </Card>
  );
}

/** Inscripción abierta (con fecha límite y botón) o cerrada. Solo si el evento tiene enlace y no terminó. */
export function EventEntry({ event }: EventProp) {
  const { t } = useTranslation();
  const longDate = useLongDate();
  if (!event.entry_url || event.status === 'finished') return null;
  return (
    <Card style={styles.entry}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '700' }]}>{event.entries_open ? t('event.entriesOpen') : t('event.entriesClosed')}</Text>
        {event.entries_open ? (
          <Text style={typography.caption}>{t('event.entriesUntil', { date: longDate(event.entry_deadline ?? event.start_date) })}</Text>
        ) : null}
      </View>
      {event.entries_open ? <Button title={t('event.enter')} onPress={() => Linking.openURL(event.entry_url)} /> : null}
    </Card>
  );
}

/** Sede, ciudad, región y país (sin repetir, ej. ciudad y región «Sídney») y el botón para abrir el mapa. */
export function EventPlace({ event }: EventProp) {
  const { t } = useTranslation();
  const place = [event.venue, event.city, event.region, event.country_name].filter(
    (line, index, all): line is string => !!line && all.findIndex((other) => other?.toLowerCase() === line.toLowerCase()) === index,
  );
  const mapUrl = hasPlace(event) ? `https://www.google.com/maps/search/?api=1&query=${event.latitude},${event.longitude}` : null;
  return (
    <Card>
      <Text style={typography.label}>{t('event.location')}</Text>
      {place.map((line, index) => (
        <Text key={line} style={index === 0 ? [typography.body, { fontWeight: '700' }] : typography.body}>
          {line}
        </Text>
      ))}
      {mapUrl ? <Button title={t('event.openMap')} variant="secondary" onPress={() => Linking.openURL(mapUrl)} /> : null}
    </Card>
  );
}

/**
 * «En el agua»: carta náutica, viento y flota sobre el mapa de la sede (si tiene coordenadas), más el botón al
 * seguimiento oficial (YB Races, Vakaros...) si el equipo lo cargó en el panel.
 */
export function EventWatersCard({ event }: EventProp) {
  const { t } = useTranslation();
  if (!hasPlace(event) && !event.live_tracking) return null;
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={typography.label}>{t('waters.section')}</Text>
      {hasPlace(event) ? <EventWaters event={event} /> : null}
      {event.live_tracking ? (
        <Button
          title={t('waters.openTracking', { provider: trackingProvider(event.live_tracking) })}
          onPress={() => Linking.openURL(event.live_tracking!)}
        />
      ) : null}
    </Card>
  );
}

/** Quién organiza: el club (con ciudad y web) o el nombre que cargó el equipo. */
export function EventOrganizer({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.organizer) return null;
  const website = event.organizer_club?.website;
  return (
    <Card>
      <Text style={typography.label}>{t('event.organizer')}</Text>
      <View style={styles.organizer}>
        <View style={styles.organizerIcon}>
          <Ionicons name={event.organizer_club ? 'people' : 'ribbon-outline'} size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.body, { fontWeight: '700' }]}>{event.organizer}</Text>
          {event.organizer_club?.city ? <Text style={typography.caption}>{event.organizer_club.city}</Text> : null}
        </View>
      </View>
      {website ? <LinkRow label={website.replace(/^https?:\/\//, '').replace(/\/$/, '')} url={website} /> : null}
    </Card>
  );
}

/** Las categorías que se corren (con sus notas) o, si no hay, las clases de barco. */
export function EventCategories({ event }: EventProp) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  if (!event.categories.length && !event.boat_classes.length) return null;
  return (
    <Card>
      <Text style={typography.label}>{event.categories.length > 0 ? t('event.categories') : t('event.classes')}</Text>
      {event.categories.length > 0 ? (
        event.categories.map((category) => (
          <View key={category.name} style={styles.category}>
            <Ionicons name="trophy-outline" size={18} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={typography.body}>{category.name}</Text>
              {category.notes ? <Text style={typography.caption}>{category.notes}</Text> : null}
            </View>
          </View>
        ))
      ) : (
        <View style={styles.tags}>
          {event.boat_classes.map((slug) => (
            <Text key={slug} style={styles.classTag}>
              {className(classes, slug)}
            </Text>
          ))}
        </View>
      )}
    </Card>
  );
}

/** «Sobre la regata»: la descripción que cargó el equipo. */
export function EventAbout({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.description && !event.cover_credit) return null;
  return (
    <Card>
      <Text style={typography.label}>{t('event.about')}</Text>
      {event.description ? <Text style={typography.body}>{event.description}</Text> : null}
      {/* Las fotos con licencia libre (Wikimedia Commons) piden citar autor y licencia. */}
      {event.cover_credit ? <Text style={typography.caption}>{event.cover_credit}</Text> : null}
    </Card>
  );
}

/** Ícono, etiqueta corta y valor (con mayúscula), en una línea. */
function InfoRow({ icon, label, value }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text style={[typography.caption, { width: 64 }]}>{label}</Text>
      <Text style={[typography.body, { flex: 1 }]}>{value.charAt(0).toUpperCase() + value.slice(1)}</Text>
    </View>
  );
}

/** Enlace externo con el ícono de «abrir afuera». */
function LinkRow({ label, url }: { label: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)} style={styles.link} hitSlop={6}>
      <Ionicons name="open-outline" size={16} color={colors.primary} />
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap', borderColor: colors.primary },
  organizer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  organizerIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  linkText: { color: colors.primary, fontWeight: '600' },
  category: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  classTag: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
