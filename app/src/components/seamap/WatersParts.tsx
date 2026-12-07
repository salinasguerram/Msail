/**
 * Piezas de «En el agua» (components/seamap/EventWaters): la leyenda y la barra de horas del viento, los chips de la
 * flota y el selector para anotar mis barcos.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { EventFleet } from '@/api/events';
import { WIND_SCALE } from '@/components/globe/globeHtml';
import { colors, fonts, radius, spacing } from '@/theme';

import type { SeaMapBoat } from './types';
import type { useAreaWind } from './useWaters';

/** Escala de colores del viento (nudos), arriba a la izquierda del mapa. */
export function WindLegend() {
  const { t } = useTranslation();
  return (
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
  );
}

/** Abajo del mapa: reproducir y elegir la hora del viento (Ahora · +3 h · +6 h · +9 h). */
export function WindTimeBar({ wind }: { wind: ReturnType<typeof useAreaWind> }) {
  const { t } = useTranslation();
  return (
    <View style={styles.timeBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(wind.playing ? 'track.pause' : 'track.play')}
        onPress={wind.togglePlay}
        hitSlop={6}
      >
        <Ionicons name={wind.playing ? 'pause' : 'play'} size={18} color="#fff" />
      </Pressable>
      {wind.hours.map((index, i) => (
        <Pressable
          key={index}
          accessibilityRole="button"
          accessibilityState={{ selected: wind.step === i }}
          onPress={() => wind.pick(i)}
          style={[styles.hour, wind.step === i && styles.hourActive]}
        >
          <Text style={[styles.hourText, wind.step === i && { color: '#fff' }]}>{i === 0 ? t('waters.now') : wind.hourLabel(index)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Un chip por barco con su velocidad; al tocarlo se resalta en el mapa. */
export function BoatChips({ boats, focus, onFocus }: { boats: SeaMapBoat[]; focus: number | null; onFocus: (id: number | null) => void }) {
  const { i18n } = useTranslation();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fleet}>
      {boats.map((boat) => {
        const active = focus === boat.id;
        return (
          <Pressable
            key={boat.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onFocus(active ? null : boat.id)}
            style={[styles.boatChip, active && { borderColor: boat.color, backgroundColor: 'rgba(47,140,255,0.12)' }]}
          >
            <BoatName name={boat.name} color={boat.color} />
            {boat.speed !== null ? (
              <Text style={styles.boatSpeed}>{boat.speed.toLocaleString(i18n.language, { maximumFractionDigits: 1 })} kn</Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Barcos de MSAIL que no están en el mapa: igual se listan, con el motivo (posición privada, sin AIS...). */
export function HiddenBoats({ fleet }: { fleet: EventFleet }) {
  const { t } = useTranslation();
  const hidden = fleet.boats.filter((b) => !b.pos);
  if (!hidden.length) return null;
  return (
    <View style={styles.fleetList}>
      {hidden.map((b) => (
        <View key={b.id} style={styles.boatChip}>
          <BoatName name={b.name} color={b.color} />
          <Text style={styles.boatSpeed}>
            {!b.position_visible ? t('waters.positionPrivate') : !b.has_ais ? t('waters.noAis') : t('waters.noPosition')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Anotar mis barcos en la regata (hasta que termine). */
export function MyBoatsEntry({
  fleet,
  entering,
  onToggle,
}: {
  fleet: EventFleet;
  entering: number | null;
  onToggle: (boat: number, entered: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.entry}>
      <Text style={styles.entryTitle}>{t('waters.enterTitle')}</Text>
      <View style={styles.fleetList}>
        {fleet.my_boats.map((b) => (
          <Pressable
            key={b.id}
            accessibilityRole="button"
            accessibilityState={{ selected: b.entered, busy: entering === b.id }}
            disabled={entering !== null}
            onPress={() => onToggle(b.id, !b.entered)}
            style={[styles.entryChip, b.entered && styles.entryChipOn]}
          >
            <Ionicons name={b.entered ? 'checkmark-circle' : 'add-circle-outline'} size={16} color={b.entered ? '#fff' : colors.primary} />
            <Text style={[styles.entryText, b.entered && { color: '#fff' }]}>{b.name}</Text>
          </Pressable>
        ))}
      </View>
      {/* Sin MMSI cargado no hay posición AIS: se avisa para que lo completen en el barco. */}
      <Text style={styles.caption}>{t(fleet.my_boats.some((b) => !b.has_mmsi) ? 'waters.enterHintMmsi' : 'waters.enterHint')}</Text>
    </View>
  );
}

function BoatName({ name, color }: { name: string; color: string }) {
  return (
    <View style={styles.boatName}>
      <View style={[styles.boatDot, { backgroundColor: color }]} />
      <Text style={styles.boatText} numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  boatChip: {
    minWidth: 92,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 2,
  },
  boatName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  boatDot: { width: 9, height: 9, borderRadius: 5 },
  boatText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14, maxWidth: 140 },
  boatSpeed: { color: colors.textMuted, fontSize: 13 },
  entry: { gap: spacing.sm, paddingTop: spacing.xs },
  entryTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  entryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  entryChipOn: { backgroundColor: colors.primary },
  entryText: { color: colors.primary, fontWeight: '600', fontSize: 13 },
  caption: { color: colors.textMuted, fontSize: 11 },
});
