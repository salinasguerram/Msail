import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getEventFleet, getRaceTrack, setFleetEntry, type EventDetail, type EventFleet, type RaceTrack } from '@/api/events';
import { getArea, type AreaForecast } from '@/api/weather';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { useDialogs } from '@/components/Dialogs';
import { WIND_SCALE } from '@/components/globe/globeHtml';
import { colors, fonts, radius, spacing } from '@/theme';
import { trackingProvider } from '@/utils/tracking';

import { SeaMap } from './SeaMap';
import type { SeaMapBoat, SeaMapMode, SeaMapWindCell } from './types';

const MODES: { key: SeaMapMode; icon: 'map-outline' | 'flag-outline' | 'boat-outline' }[] = [
  { key: 'chart', icon: 'map-outline' },
  { key: 'wind', icon: 'flag-outline' },
  { key: 'fleet', icon: 'boat-outline' },
];
/** Horas del viento que se pueden elegir: ahora y cada 3 horas (como el boceto: Ahora · 12:00 · 15:00 · 18:00). */
const WIND_STEPS = [0, 3, 6, 9];
const PLAY_MS = 1600;
/** Con la regata en curso, la flota de MSAIL se actualiza cada 5 minutos (lo mismo que tarda en cambiar la posición AIS). */
const FLEET_REFRESH_MS = 5 * 60 * 1000;

/** Hora del pronóstico (viene en UTC, con o sin «Z» o «+00:00») a milisegundos. */
function parseTime(time: string) {
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(time) ? time : `${time}Z`);
}

/** Rumbo (grados) entre dos puntos [lat, lng]. */
function bearing([la1, lo1]: [number, number], [la2, lo2]: [number, number]) {
  const toRad = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * toRad) * Math.cos(la2 * toRad);
  const x = Math.cos(la1 * toRad) * Math.sin(la2 * toRad) - Math.sin(la1 * toRad) * Math.cos(la2 * toRad) * Math.cos((lo2 - lo1) * toRad);
  return (Math.atan2(y, x) / toRad + 360) % 360;
}

/** Último tramo del recorrido de cada barco: posición, rumbo y velocidad (nudos, en los últimos ~60 s). */
function toBoats(track: RaceTrack): SeaMapBoat[] {
  return track.boats.map((boat) => {
    const points = boat.points;
    const last = points[points.length - 1];
    let speed: number | null = null;
    let cog: number | null = null;
    if (points.length > 1) {
      let k = points.length - 2;
      while (k > 0 && last[0] - points[k][0] < 60) k--;
      const from = points[k];
      const nm = Math.hypot((last[1] - from[1]) * 60, (last[2] - from[2]) * 60 * Math.cos((from[1] * Math.PI) / 180));
      const hours = (last[0] - from[0]) / 3600;
      speed = hours > 0 ? nm / hours : null;
      cog = bearing([from[1], from[2]], [last[1], last[2]]);
    }
    return {
      id: boat.id,
      name: boat.boat_name || boat.sail_number,
      color: boat.color,
      track: points.map(([, lat, lng]) => [lat, lng] as [number, number]),
      pos: last ? [last[1], last[2]] : null,
      cog,
      speed,
    };
  });
}

/**
 * «En el agua» de una regata (bocetos de Miguel): Carta náutica, Viento de la zona y Flota con el GPS de los barcos,
 * sobre un mapa de la sede. El botón del planeta abre el pronóstico de la sede en Clima.
 */
export function EventWaters({ event }: { event: EventDetail }) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<SeaMapMode>('chart');
  const [area, setArea] = useState<AreaForecast | null>(null);
  // Cuándo llegó el pronóstico: de ahí sale la columna de «ahora».
  const [areaAt, setAreaAt] = useState(0);
  const [areaError, setAreaError] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [race, setRace] = useState<RaceTrack | null>(null);
  const [focusBoat, setFocusBoat] = useState<number | null>(null);
  // Barcos de MSAIL en la regata (anotados por sus dueños o en los resultados), con su posición AIS.
  const [fleet, setFleet] = useState<EventFleet | null>(null);
  const [entering, setEntering] = useState<number | null>(null);
  const { user } = useAuth();
  const { notify } = useDialogs();
  const lat = Number(event.latitude);
  const lng = Number(event.longitude);
  const firstTrack = event.tracks?.[0]?.id ?? null;

  // El viento y la flota se piden recién cuando se abre esa pestaña.
  useEffect(() => {
    if (mode !== 'wind' || area || areaError) return undefined;
    let active = true;
    getArea(`event:${event.slug}`)
      .then((data) => {
        if (!active) return;
        setArea(data);
        setAreaAt(Date.now());
      })
      .catch(() => active && setAreaError(true));
    return () => {
      active = false;
    };
  }, [mode, area, areaError, event.slug]);
  useEffect(() => {
    if (mode !== 'fleet' || race || firstTrack === null) return undefined;
    let active = true;
    getRaceTrack(firstTrack)
      .then((data) => active && setRace(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode, race, firstTrack]);

  // Flota de MSAIL: se pide al abrir la pestaña y, con la regata en curso, se actualiza sola.
  useEffect(() => {
    if (mode !== 'fleet') return undefined;
    let active = true;
    const load = () =>
      getEventFleet(event.slug)
        .then((data) => active && setFleet(data))
        .catch(() => {});
    load();
    const timer = event.status === 'live' ? setInterval(load, FLEET_REFRESH_MS) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [mode, event.slug, event.status, user?.id]);

  async function toggleEntry(boat: number, entered: boolean) {
    setEntering(boat);
    try {
      setFleet(await setFleetEntry(event.slug, boat, entered));
      notify(t(entered ? 'waters.entered' : 'waters.left'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setEntering(null);
    }
  }

  // Columnas del pronóstico más cercanas a ahora, +3, +6 y +9 h (el pronóstico puede venir cada 1 o cada 3 horas).
  const hours = useMemo(() => {
    if (!area || !area.times.length) return [];
    const stamps = area.times.map(parseTime);
    const picked: number[] = [];
    WIND_STEPS.forEach((offset) => {
      const target = areaAt + offset * 3_600_000;
      let best = 0;
      stamps.forEach((stamp, i) => {
        if (Math.abs(stamp - target) < Math.abs(stamps[best] - target)) best = i;
      });
      if (!picked.includes(best)) picked.push(best);
    });
    return picked;
  }, [area, areaAt]);
  const column = hours[Math.min(step, Math.max(hours.length - 1, 0))] ?? 0;
  const wind: SeaMapWindCell[] | null = useMemo(
    () => (area ? area.points.map((p) => ({ lat: p.lat, lng: p.lng, speed: p.wind[column] ?? null, direction: p.wind_dir[column] ?? null })) : null),
    [area, column],
  );
  // El track oficial de la carrera (GPX) tiene prioridad; si no hay, los barcos de MSAIL con posición AIS.
  const msailBoats = useMemo<SeaMapBoat[]>(
    () =>
      (fleet?.boats ?? [])
        .filter((b) => b.pos)
        .map((b) => ({ id: b.id, name: b.name || b.sail_number, color: b.color, track: b.track, pos: b.pos, cog: b.cog, speed: b.speed })),
    [fleet],
  );
  const boats = useMemo(() => (race ? toBoats(race) : msailBoats), [race, msailBoats]);
  const showMsail = mode === 'fleet' && firstTrack === null;
  const fleetNotice = !fleet
    ? null
    : fleet.boats.length === 0
      ? null
      : fleet.status === 'upcoming'
        ? t('waters.fleetUpcoming', { count: fleet.boats.length })
        : msailBoats.length === 0
          ? t('waters.fleetNoPositions')
          : null;

  useEffect(() => {
    if (!playing || hours.length < 2) return undefined;
    const timer = setInterval(() => setStep((s) => (s + 1) % hours.length), PLAY_MS);
    return () => clearInterval(timer);
  }, [playing, hours.length]);

  const hourLabel = (index: number) => {
    if (!area) return '';
    const local = new Date(parseTime(area.times[index]) + area.utc_offset_seconds * 1000);
    return `${String(local.getUTCHours()).padStart(2, '0')}:00`;
  };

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
            <Text style={[styles.placeText, { flex: 1 }]} numberOfLines={1}>
              {event.venue}
            </Text>
          </>
        ) : null}
      </View>

      <View style={styles.mapWrap}>
        <SeaMap
          center={{ lat, lng }}
          zoom={11}
          mode={mode}
          wind={mode === 'wind' ? wind : null}
          boats={boats}
          focusBoat={focusBoat}
          onBoat={setFocusBoat}
          style={StyleSheet.absoluteFill}
          accessibilityLabel={t(`waters.${mode}Label`, { place: event.venue || event.city })}
        />

        {/* Viento: leyenda arriba a la izquierda. */}
        {mode === 'wind' && area ? (
          <View style={styles.legend} pointerEvents="none">
            <Text style={styles.legendTitle}>{t('waters.windKn')}</Text>
            <View style={styles.legendBar}>
              {WIND_SCALE.map((s) => (
                <View key={s.knots} style={{ flex: 1, backgroundColor: s.color }} />
              ))}
            </View>
            <View style={styles.legendLabels}>
              {WIND_SCALE.map((s) => (
                <Text key={s.knots} style={styles.legendText}>
                  {s.knots}
                </Text>
              ))}
            </View>
          </View>
        ) : null}
        {mode === 'wind' && !area ? (
          <View style={styles.notice}>
            {areaError ? <Text style={styles.noticeText}>{t('waters.windError')}</Text> : <ActivityIndicator color={colors.primary} />}
          </View>
        ) : null}
        {showMsail && msailBoats.length === 0 ? (
          <View style={styles.notice}>
            <Ionicons name="boat-outline" size={26} color={colors.textMuted} />
            <Text style={styles.noticeText}>
              {fleetNotice ??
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

        {/* Viento: hora (Ahora · +3 h · +6 h · +9 h) y reproducir. */}
        {mode === 'wind' && hours.length > 1 ? (
          <View style={styles.timeBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(playing ? 'track.pause' : 'track.play')}
              onPress={() => setPlaying((p) => !p)}
              hitSlop={6}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={18} color="#fff" />
            </Pressable>
            {hours.map((index, i) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityState={{ selected: step === i }}
                onPress={() => {
                  setPlaying(false);
                  setStep(i);
                }}
                style={[styles.hour, step === i && styles.hourActive]}
              >
                <Text style={[styles.hourText, step === i && { color: '#fff' }]}>{i === 0 ? t('waters.now') : hourLabel(index)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {/* Flota: un chip por barco con su velocidad; al tocarlo se resalta en el mapa. */}
      {mode === 'fleet' && boats.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fleet}>
          {boats.map((boat) => {
            const active = focusBoat === boat.id;
            return (
              <Pressable
                key={boat.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setFocusBoat(active ? null : boat.id)}
                style={[styles.boatChip, active && { borderColor: boat.color, backgroundColor: 'rgba(47,140,255,0.12)' }]}
              >
                <View style={styles.boatName}>
                  <View style={[styles.boatDot, { backgroundColor: boat.color }]} />
                  <Text style={styles.boatText} numberOfLines={1}>
                    {boat.name}
                  </Text>
                </View>
                {boat.speed !== null ? (
                  <Text style={styles.boatSpeed}>{boat.speed.toLocaleString(i18n.language, { maximumFractionDigits: 1 })} kn</Text>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {/* Barcos de MSAIL sin posición en el mapa: igual se listan, con el motivo. */}
      {showMsail && fleet && fleet.boats.some((b) => !b.pos) ? (
        <View style={styles.fleetList}>
          {fleet.boats
            .filter((b) => !b.pos)
            .map((b) => (
              <View key={b.id} style={styles.boatChip}>
                <View style={styles.boatName}>
                  <View style={[styles.boatDot, { backgroundColor: b.color }]} />
                  <Text style={styles.boatText} numberOfLines={1}>
                    {b.name}
                  </Text>
                </View>
                <Text style={styles.boatSpeed}>
                  {!b.position_visible ? t('waters.positionPrivate') : !b.has_ais ? t('waters.noAis') : t('waters.noPosition')}
                </Text>
              </View>
            ))}
        </View>
      ) : null}
      {/* Anotar mi barco en la regata (hasta que termine). */}
      {showMsail && user && fleet?.can_enter && fleet.my_boats.length ? (
        <View style={styles.entry}>
          <Text style={styles.entryTitle}>{t('waters.enterTitle')}</Text>
          <View style={styles.fleetList}>
            {fleet.my_boats.map((b) => (
              <Pressable
                key={b.id}
                accessibilityRole="button"
                accessibilityState={{ selected: b.entered, busy: entering === b.id }}
                disabled={entering !== null}
                onPress={() => toggleEntry(b.id, !b.entered)}
                style={[styles.entryChip, b.entered && styles.entryChipOn]}
              >
                <Ionicons name={b.entered ? 'checkmark-circle' : 'add-circle-outline'} size={16} color={b.entered ? '#fff' : colors.primary} />
                <Text style={[styles.entryText, b.entered && { color: '#fff' }]}>{b.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.caption}>{t(fleet.my_boats.some((b) => !b.has_mmsi) ? 'waters.enterHintMmsi' : 'waters.enterHint')}</Text>
        </View>
      ) : null}
      {mode === 'fleet' && race?.is_demo ? <Text style={styles.caption}>{t('track.demo')}</Text> : null}
      {mode === 'chart' ? <Text style={styles.caption}>{t('waters.chartNote')}</Text> : null}
      {mode === 'wind' && area ? <Text style={styles.caption}>{t('waters.windSource', { source: area.source.name })}</Text> : null}
    </View>
  );
}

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
  legend: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 150,
    padding: spacing.sm,
    gap: 4,
    borderRadius: radius.md,
    backgroundColor: 'rgba(5,11,24,0.82)',
  },
  legendTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  legendBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  legendLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  legendText: { color: colors.textMuted, fontSize: 10 },
  notice: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: '38%',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(5,11,24,0.85)',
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
    backgroundColor: 'rgba(5,11,24,0.85)',
  },
  timeBar: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(5,11,24,0.88)',
  },
  hour: { flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: radius.pill },
  hourActive: { borderWidth: 1, borderColor: colors.primary },
  hourText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  fleet: { gap: spacing.sm },
  fleetList: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  entry: { gap: spacing.sm, paddingTop: spacing.xs },
  entryTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  entryChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary },
  entryChipOn: { backgroundColor: colors.primary },
  entryText: { color: colors.primary, fontWeight: '600', fontSize: 13 },
  boatChip: { minWidth: 92, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 2 },
  boatName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  boatDot: { width: 9, height: 9, borderRadius: 5 },
  boatText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14, maxWidth: 140 },
  boatSpeed: { color: colors.textMuted, fontSize: 13 },
  caption: { color: colors.textMuted, fontSize: 11 },
});
