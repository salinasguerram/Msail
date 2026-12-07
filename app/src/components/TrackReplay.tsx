import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import type { RaceTrack } from '@/api/events';
import { colors, fonts, radius, spacing } from '@/theme';
import { buildCourse, indexAt, standingsAt } from '@/utils/leaderboard';

const SPEEDS = [10, 30, 60] as const;
const TICK_MS = 50;

type Boat = RaceTrack['boats'][number] & {
  times: number[];
  xs: number[];
  ys: number[];
  /** Recorrido completo en coordenadas de pantalla ("x,y x,y ..."). */
  full: string;
};

/** Posición del barco en el tiempo t (interpolada entre dos puntos del GPS). */
function positionAt(boat: Boat, t: number) {
  const i = indexAt(boat.points, t);
  const j = Math.min(i + 1, boat.times.length - 1);
  const span = boat.times[j] - boat.times[i];
  const f = span > 0 ? Math.min(1, Math.max(0, (t - boat.times[i]) / span)) : 0;
  return { i, x: boat.xs[i] + (boat.xs[j] - boat.xs[i]) * f, y: boat.ys[i] + (boat.ys[j] - boat.ys[i]) * f };
}

/** Millas náuticas: con un decimal, o en metros por debajo de 0,1 mn. */
const miles = (value: number) => (value < 0.1 ? `${Math.round(value * 1852)} m` : `${value.toFixed(1)} mn`);

const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
};

/**
 * Repetición de una carrera con el GPS de cada barco (como Telltale): recorridos de colores, posición de cada barco,
 * reloj, velocidad y orden de llegada. Se puede pausar, adelantar (x10, x30, x60) y saltar a cualquier momento.
 */
export function TrackReplay({ track }: { track: RaceTrack }) {
  const { t, i18n } = useTranslation();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const width = Math.min(screenW - spacing.lg * 2, 720);
  const height = Math.round(Math.min(screenH * 0.55, width * 1.1));
  const start = track.start ?? 0;
  const end = track.end ?? 0;
  const [time, setTime] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(30);
  const [barWidth, setBarWidth] = useState(1);
  // Seguir a los punteros: el tablero se acerca a los 3 primeros y los acompaña.
  const [follow, setFollow] = useState(false);
  const course = useMemo(() => buildCourse(track.boats), [track]);

  // Proyección plana (alcanza para las pocas millas de una carrera), ajustada al tablero con un margen.
  const boats = useMemo<Boat[]>(() => {
    const all = track.boats.flatMap((b) => b.points);
    if (!all.length) return [];
    const lats = all.map((p) => p[1]);
    const lngs = all.map((p) => p[2]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
    const spanX = Math.max((maxLng - minLng) * k, 1e-6);
    const spanY = Math.max(maxLat - minLat, 1e-6);
    const pad = 28;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const offX = (width - spanX * scale) / 2;
    const offY = (height - spanY * scale) / 2;
    return track.boats.map((b) => {
      const xs = b.points.map((p) => offX + (p[2] - minLng) * k * scale);
      const ys = b.points.map((p) => offY + (maxLat - p[1]) * scale);
      return {
        ...b,
        times: b.points.map((p) => p[0]),
        xs,
        ys,
        full: xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' '),
      };
    });
  }, [track, width, height]);

  // Reproducción: avanza `speed` segundos de carrera por cada segundo real.
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      setTime((current) => {
        const next = current + (speed * TICK_MS) / 1000;
        if (next >= end) {
          setPlaying(false);
          return end;
        }
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, speed, end]);

  const positions = boats.map((boat) => ({ boat, ...positionAt(boat, time) }));
  const byId = new Map(positions.map((p) => [p.boat.id, p]));
  const ranking = course
    ? standingsAt(course, track.boats, time).flatMap((row) => {
        const p = byId.get(row.id);
        return p ? [{ ...row, boat: p.boat }] : [];
      })
    : [];
  const finishedCount = ranking.filter((r) => r.finished || r.out).length;
  const allDone = finishedCount === ranking.length;

  // Vista: todo el campo, o de cerca sobre los 3 primeros (sin acercarse de más, para que se entienda dónde están).
  let view = { x: 0, y: 0, w: width, h: height };
  if (follow) {
    const lead = ranking.filter((r) => !r.out).slice(0, 3).map((r) => byId.get(r.id)!);
    if (lead.length) {
      const xs = lead.map((p) => p.x);
      const ys = lead.map((p) => p.y);
      const pad = 48;
      let w = Math.max(Math.max(...xs) - Math.min(...xs) + pad * 2, width / 4);
      let h = Math.max(Math.max(...ys) - Math.min(...ys) + pad * 2, height / 4);
      // Misma proporción que el tablero.
      if (w / h > width / height) h = (w * height) / width;
      else w = (h * width) / height;
      w = Math.min(w, width);
      h = Math.min(h, height);
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      view = { x: cx - w / 2, y: cy - h / 2, w, h };
    }
  }
  // Al acercarse, los barcos, las líneas y los nombres conservan su tamaño en pantalla.
  const k = view.w / width;
  const progress = end > start ? (time - start) / (end - start) : 0;
  const startTime = new Date(start * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });

  const seek = (x: number) => setTime(start + Math.min(1, Math.max(0, x / barWidth)) * (end - start));

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.board}>
        <Svg width={width} height={height} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}>
          <Rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#0b2340" />
          {/* Recorrido completo, tenue. */}
          {boats.map((boat) => (
            <Polyline key={`full-${boat.id}`} points={boat.full} fill="none" stroke={boat.color} strokeOpacity={0.14} strokeWidth={1 * k} />
          ))}
          {/* Lo navegado hasta ahora, con el color del barco. */}
          {positions.map(({ boat, i, x, y }) => {
            const done = boat.xs
              .slice(0, i + 1)
              .map((px, n) => `${px.toFixed(1)},${boat.ys[n].toFixed(1)}`)
              .concat(`${x.toFixed(1)},${y.toFixed(1)}`)
              .join(' ');
            return <Polyline key={`done-${boat.id}`} points={done} fill="none" stroke={boat.color} strokeOpacity={0.9} strokeWidth={1.6 * k} />;
          })}
          {positions.map(({ boat, x, y }) => (
            <G key={`boat-${boat.id}`}>
              <Circle cx={x} cy={y} r={4.5 * k} fill={boat.color} stroke="#0b2340" strokeWidth={1.5 * k} />
              <SvgText x={x + 7 * k} y={y + 4 * k} fill="#e6edf7" fontSize={10 * k} fontWeight="700">
                {boat.boat_name}
              </SvgText>
            </G>
          ))}
        </Svg>
        <View style={styles.clock} pointerEvents="none">
          <Text style={styles.clockMain}>{clock(time - start)}</Text>
          <Text style={styles.clockSub}>{t('track.startedAt', { time: startTime })}</Text>
        </View>
        {ranking.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: follow }}
            onPress={() => setFollow((f) => !f)}
            style={[styles.follow, follow && styles.followOn]}
          >
            <Ionicons name={follow ? 'contract-outline' : 'trophy-outline'} size={15} color="#fff" />
            <Text style={styles.followText}>{t(follow ? 'track.allFleet' : 'track.leaders')}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(playing ? 'track.pause' : 'track.play')}
          onPress={() => {
            if (!playing && time >= end) setTime(start);
            setPlaying((p) => !p);
          }}
          style={styles.play}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={22} color="#fff" />
        </Pressable>
        <View
          style={styles.bar}
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => seek(e.nativeEvent.locationX)}
          onResponderMove={(e) => seek(e.nativeEvent.locationX)}
          accessibilityRole="adjustable"
          accessibilityLabel={t('track.timeline')}
        >
          <View style={styles.barTrack} />
          <View style={[styles.barFill, { width: `${progress * 100}%` }]} />
          <View style={[styles.barKnob, { left: `${progress * 100}%` }]} />
        </View>
      </View>
      <View style={styles.speeds}>
        {SPEEDS.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: speed === value }}
            onPress={() => setSpeed(value)}
            style={[styles.speed, speed === value && styles.speedOn]}
          >
            <Text style={[styles.speedText, speed === value && { color: '#fff' }]}>x{value}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.results}>
        <Text style={styles.resultsTitle}>{t(allDone ? 'track.finalResults' : 'track.liveResults')}</Text>
        <View style={styles.row}>
          <Text style={[styles.head, { flex: 1 }]}>{t('track.boat')}</Text>
          <Text style={[styles.head, styles.num]}>{t('track.gap')}</Text>
          <Text style={[styles.head, styles.num]}>{t(allDone ? 'track.maxSpeed' : 'track.now')}</Text>
        </View>
        {ranking.map((row) => (
          <View key={row.id} style={styles.row}>
            <View style={[styles.swatch, { backgroundColor: row.boat.color }]} />
            <Text style={styles.pos}>{row.out ? '–' : String(row.rank).padStart(2, '0')}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {row.boat.boat_name}
              {row.boat.sail_number ? <Text style={styles.sail}> {row.boat.sail_number}</Text> : null}
            </Text>
            <Text style={[styles.value, styles.num, row.rank === 1 && !row.out && { color: '#facc15' }]}>
              {row.out
                ? t('track.retired')
                : row.finishGap !== null
                  ? row.finishGap === 0
                    ? '🏁'
                    : `+${clock(row.finishGap)}`
                  : row.rank === 1
                    ? t('track.leader')
                    : `+${miles(row.behind)}`}
            </Text>
            <Text style={[styles.value, styles.num]}>
              {allDone ? `${row.boat.max_speed_kn.toFixed(1)} kn` : row.finished ? '🏁' : row.out ? '–' : `${row.speed.toFixed(1)} kn`}
            </Text>
          </View>
        ))}
        {ranking[0] && !ranking[0].finished && !ranking[0].out ? (
          <Text style={styles.note}>{t('track.toFinish', { nm: miles(ranking[0].dtf) })}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  board: { alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(120,160,230,0.35)' },
  clock: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(5,11,24,0.75)',
  },
  clockMain: { color: '#facc15', fontFamily: fonts.display, fontSize: 22 },
  clockSub: { color: colors.textMuted, fontSize: 11 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  play: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#2fb8e0', alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1, height: 30, justifyContent: 'center' },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: colors.border },
  barFill: { position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: '#2fd4e0' },
  barKnob: {
    position: 'absolute',
    width: 16,
    height: 16,
    marginLeft: -8,
    borderRadius: 8,
    backgroundColor: '#2fd4e0',
    borderWidth: 2,
    borderColor: '#fff',
  },
  speeds: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end' },
  speed: { paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  speedOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  speedText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  results: {
    gap: 6,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.35)',
    backgroundColor: 'rgba(11,23,48,0.9)',
  },
  resultsTitle: { color: colors.text, fontFamily: fonts.heading, fontSize: 18, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  head: { color: colors.textMuted, fontSize: 12 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  pos: { color: colors.textMuted, fontSize: 13, width: 22 },
  name: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 15 },
  sail: { color: colors.textMuted, fontWeight: '400', fontSize: 12 },
  value: { color: colors.text, fontSize: 14 },
  num: { width: 66, textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: 11, marginTop: spacing.xs },
  follow: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(5,11,24,0.8)',
  },
  followOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  followText: { color: '#fff', fontWeight: '700', fontSize: 12 },
});
