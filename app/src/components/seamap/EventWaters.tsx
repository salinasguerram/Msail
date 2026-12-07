/**
 * «En el agua» de una regata (bocetos de Miguel): Carta náutica, Viento de la zona y Flota con el GPS de los barcos,
 * sobre un mapa de la sede. El botón del planeta abre el pronóstico de la sede en Clima.
 *
 * Los datos (viento y flota) salen de useWaters.ts; las piezas sobre el mapa, de WatersParts.tsx.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { EventDetail } from '@/api/events';
import { useAuth } from '@/auth/AuthContext';
import { colors, fonts, radius, spacing } from '@/theme';
import { trackingProvider } from '@/utils/tracking';

import { SeaMap } from './SeaMap';
import type { SeaMapMode } from './types';
import { useAreaWind, useWatersFleet } from './useWaters';
import { BoatChips, HiddenBoats, MyBoatsEntry, WindLegend, WindTimeBar } from './WatersParts';

const MODES: { key: SeaMapMode; icon: 'map-outline' | 'flag-outline' | 'boat-outline' }[] = [
  { key: 'chart', icon: 'map-outline' },
  { key: 'wind', icon: 'flag-outline' },
  { key: 'fleet', icon: 'boat-outline' },
];

export function EventWaters({ event }: { event: EventDetail }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [mode, setMode] = useState<SeaMapMode>('chart');
  const [focusBoat, setFocusBoat] = useState<number | null>(null);
  const wind = useAreaWind(event.slug, mode === 'wind');
  const fleet = useWatersFleet(event, mode === 'fleet');
  const showMsail = mode === 'fleet' && fleet.usesMsail;

  return (
    <View style={styles.box}>
      <View style={styles.segment} accessibilityRole="tablist">
        {MODES.map((item) => {
          const active = mode === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setMode(item.key)}
              style={[styles.segmentItem, active && styles.segmentActive]}
            >
              <Ionicons name={item.icon} size={18} color={active ? '#fff' : colors.textMuted} />
              <Text style={[styles.segmentText, active && { color: '#fff' }]}>{t(`waters.${item.key}`)}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.placeRow}>
        <Ionicons name="location-outline" size={18} color={colors.text} />
        <Text style={styles.placeText} numberOfLines={1}>
          {event.city || event.country_name}
        </Text>
        {event.venue ? (
          <>
            <View style={styles.placeDivider} />
            {/* La sede suele ser larga: en el celular puede ir en dos líneas antes de cortarse. */}
            <Text style={[styles.placeText, { flex: 1 }]} numberOfLines={2}>
              {event.venue}
            </Text>
          </>
        ) : null}
      </View>

      <View style={styles.mapWrap}>
        <SeaMap
          center={{ lat: Number(event.latitude), lng: Number(event.longitude) }}
          zoom={11}
          mode={mode}
          wind={mode === 'wind' ? wind.cells : null}
          boats={fleet.boats}
          focusBoat={focusBoat}
          onBoat={setFocusBoat}
          style={StyleSheet.absoluteFill}
          accessibilityLabel={t(`waters.${mode}Label`, { place: event.venue || event.city })}
        />

        {mode === 'wind' && wind.area ? <WindLegend /> : null}
        {mode === 'wind' && !wind.area ? (
          <View style={styles.notice}>
            {wind.failed ? <Text style={styles.noticeText}>{t('waters.windError')}</Text> : <ActivityIndicator color={colors.primary} />}
          </View>
        ) : null}
        {showMsail && fleet.msailBoats.length === 0 ? (
          <View style={styles.notice}>
            <Ionicons name="boat-outline" size={26} color={colors.textMuted} />
            <Text style={styles.noticeText}>
              {fleet.notice ??
                (event.live_tracking ? t('waters.trackingHere', { provider: trackingProvider(event.live_tracking) }) : t('waters.noFleet'))}
            </Text>
          </View>
        ) : null}

        {/* Botón del planeta: abre el pronóstico de la sede en Clima. */}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('waters.openWeather')}
          onPress={() => router.push({ pathname: '/weather', params: { place: `event:${event.slug}` } })}
          style={styles.globeButton}
        >
          <Ionicons name="globe-outline" size={24} color="#fff" />
        </Pressable>

        {mode === 'wind' && wind.hours.length > 1 ? <WindTimeBar wind={wind} /> : null}
      </View>

      {mode === 'fleet' && fleet.boats.length ? <BoatChips boats={fleet.boats} focus={focusBoat} onFocus={setFocusBoat} /> : null}
      {showMsail && fleet.fleet ? <HiddenBoats fleet={fleet.fleet} /> : null}
      {showMsail && user && fleet.fleet?.can_enter && fleet.fleet.my_boats.length ? (
        <MyBoatsEntry fleet={fleet.fleet} entering={fleet.entering} onToggle={fleet.toggleEntry} />
      ) : null}
      {mode === 'fleet' && fleet.race?.is_demo ? <Text style={styles.caption}>{t('track.demo')}</Text> : null}
      {mode === 'chart' ? <Text style={styles.caption}>{t('waters.chartNote')}</Text> : null}
      {mode === 'wind' && wind.area ? <Text style={styles.caption}>{t('waters.windSource', { source: wind.area.source.name })}</Text> : null}
    </View>
  );
}

const overlay = 'rgba(5,11,24,0.85)';

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  segment: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  segmentItem: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 15 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  placeText: { color: colors.text, fontSize: 15 },
  placeDivider: { width: 1, height: 18, backgroundColor: colors.border, marginHorizontal: spacing.xs },
  mapWrap: { height: 380, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  notice: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: '38%',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: overlay,
  },
  noticeText: { color: colors.text, fontSize: 13, textAlign: 'center' },
  globeButton: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm + 52,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: overlay,
  },
  caption: { color: colors.textMuted, fontSize: 11 },
});
