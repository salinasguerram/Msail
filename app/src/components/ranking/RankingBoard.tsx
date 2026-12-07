/**
 * La tabla del ranking: el podio (los tres primeros en tarjetas con foto), las filas del 4º para abajo (que se abren
 * con las regatas que suman) y la explicación de cómo se calculan los puntos.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { RankingEntry, RankingOptions } from '@/api/ranking';
import { Avatar, nameInitials } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { flagUrl, sailingCode } from '@/utils/countries';

/** Oro, plata y bronce. */
const MEDALS = ['#f5c542', '#c9d3e0', '#d9925b'];

function formatPoints(points: number, language: string) {
  return points.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Bandera y código de vela del país (ej. ARG). */
function Flag({ iso }: { iso: string | null }) {
  if (!iso) return null;
  return (
    <View style={styles.flagRow}>
      <Image source={{ uri: flagUrl(iso) }} style={styles.flag} accessibilityIgnoresInvertColors />
      <Text style={styles.flagCode}>{sailingCode(iso)}</Text>
    </View>
  );
}

/** Los tres primeros en tarjetas: el 1º al medio, más grande y más arriba; estrellas 3, 2 y 1. */
export function Podium({ entries }: { entries: RankingEntry[] }) {
  const { t, i18n } = useTranslation();
  const order = [entries[1], entries[0], entries[2]];
  return (
    <View style={styles.podium}>
      {order.map((entry, i) => {
        if (!entry) return <View key={i} style={styles.podiumSlot} />;
        const medal = MEDALS[entry.rank - 1] ?? colors.border;
        const first = entry.rank === 1;
        return (
          <View
            key={entry.key}
            accessible
            accessibilityLabel={`${entry.rank}. ${entry.name}, ${formatPoints(entry.points, i18n.language)} ${t('ranking.pts')}`}
            style={[styles.podiumSlot, !first && { marginTop: spacing.xl }]}
          >
            <View style={[styles.podiumCard, { borderColor: medal }, first && styles.podiumCardFirst]}>
              <View style={[styles.photo, { height: first ? 96 : 80 }]}>
                {entry.sailor?.avatar ? (
                  <Image source={{ uri: entry.sailor.avatar }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <Text style={[styles.photoInitials, { color: medal }]}>{nameInitials(entry.name)}</Text>
                )}
                <View style={[styles.rankBadge, { backgroundColor: medal }]}>
                  <Text style={styles.rankBadgeText}>{entry.rank}</Text>
                </View>
                <Text style={[styles.stars, { color: medal }]}>{'★'.repeat(4 - entry.rank)}</Text>
              </View>
              <View style={styles.podiumInfo}>
                <Text style={styles.podiumName} numberOfLines={2}>
                  {entry.name}
                </Text>
                <Flag iso={entry.country} />
                <View style={styles.podiumDivider} />
                <Text style={styles.podiumPoints}>
                  {formatPoints(entry.points, i18n.language)} <Text style={styles.ptsUnit}>{t('ranking.pts')}</Text>
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Encabezado de la tabla (Pos. · Regatista · Puntos). */
export function TableHead() {
  const { t } = useTranslation();
  return (
    <View style={styles.tableHead}>
      <Text style={[styles.headText, { width: 64 }]}>{t('ranking.rankColumn')}</Text>
      <Text style={[styles.headText, { flex: 1 }]}>{t('ranking.sailorColumn')}</Text>
      <Text style={styles.headText}>{t('ranking.pointsColumn')}</Text>
    </View>
  );
}

/** Una fila de la tabla; abierta, muestra cada regata con su puesto, nivel y puntos (tachados los descartes). */
export function RankingRow({ entry, open, onToggle }: { entry: RankingEntry; open: boolean; onToggle: () => void }) {
  const { t, i18n } = useTranslation();
  return (
    <View style={[styles.row, open && { borderColor: colors.primary }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.rowMain}>
        <Text style={styles.rank}>{entry.rank}</Text>
        <Movement entry={entry} />
        <Avatar uri={entry.sailor?.avatar ?? null} initials={nameInitials(entry.name)} size={32} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.rowName} numberOfLines={1}>
            {entry.name}
          </Text>
          <Flag iso={entry.country} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.points}>
            {formatPoints(entry.points, i18n.language)} <Text style={styles.ptsUnit}>{t('ranking.pts')}</Text>
          </Text>
          <Text style={typography.caption}>{t('ranking.regattas', { count: entry.events })}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.details}>
          {entry.results.map((result) => (
            <Pressable
              key={`${result.event.slug}:${result.category ?? ''}`}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/events/[slug]', params: { slug: result.event.slug } })}
              style={styles.result}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.body, !result.counted && { color: colors.textMuted }]} numberOfLines={1}>
                  {result.event.name}
                </Text>
                <Text style={typography.caption} numberOfLines={1}>
                  {[
                    result.position ? t('ranking.place', { position: result.position, fleet: result.fleet }) : result.status.toUpperCase(),
                    t(`ranking.levels.${result.level}`),
                    result.category,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text style={[styles.resultPoints, !result.counted && styles.discarded]}>
                {result.points.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}
              </Text>
            </Pressable>
          ))}
          {entry.results.some((r) => !r.counted) ? <Text style={typography.caption}>{t('ranking.discarded')}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Cuántos puestos subió o bajó desde la actualización anterior («NUEVO» si recién entra). */
function Movement({ entry }: { entry: RankingEntry }) {
  const { t } = useTranslation();
  if (entry.is_new) return <Text style={[styles.move, { color: colors.primary }]}>{t('ranking.new')}</Text>;
  if (!entry.movement) return <Text style={[styles.move, { color: colors.textMuted }]}>–</Text>;
  const up = entry.movement > 0;
  const color = up ? colors.success : colors.danger;
  return (
    <View style={styles.moveBox} accessibilityLabel={t(up ? 'ranking.up' : 'ranking.down', { count: Math.abs(entry.movement) })}>
      <Ionicons name={up ? 'caret-up' : 'caret-down'} size={12} color={color} />
      <Text style={[styles.moveText, { color }]}>
        {up ? '+' : '−'}
        {Math.abs(entry.movement)}
      </Text>
    </View>
  );
}

/** «Cómo se calcula»: puntos por puesto, mejores resultados que suman y el coeficiente de cada nivel de regata. */
export function RankingRules({ rules }: { rules: RankingOptions['rules'] }) {
  const { t } = useTranslation();
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={typography.body}>{t('ranking.howPoints')}</Text>
      <Text style={typography.body}>{t('ranking.howBest', { count: rules.best_of, fleet: rules.min_fleet })}</Text>
      <View style={styles.levels}>
        {rules.levels.map((level) => (
          <View key={level.key} style={styles.level}>
            <Text style={styles.levelName}>{t(`ranking.levels.${level.key}`)}</Text>
            <Text style={styles.levelCoef}>×{level.coefficient.toLocaleString(undefined, { maximumFractionDigits: 2 })}</Text>
          </View>
        ))}
      </View>
      <Text style={typography.caption}>{t('ranking.howOfficial')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  flagRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  flag: { width: 18, height: 12, borderRadius: 2 },
  flagCode: { color: colors.textMuted, fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  // Podio: tres tarjetas con foto; la del medio (1º) más alta y con borde dorado.
  podium: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingTop: spacing.sm },
  podiumSlot: { flex: 1, minWidth: 0 },
  podiumCard: { borderRadius: radius.md, borderWidth: 2, backgroundColor: colors.surface, overflow: 'hidden' },
  podiumCardFirst: { shadowColor: '#f5c542', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  photo: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  photoInitials: { fontFamily: fonts.display, fontSize: 24 },
  rankBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(5,11,24,0.6)',
  },
  rankBadgeText: { color: colors.background, fontFamily: fonts.display, fontSize: 12 },
  stars: { position: 'absolute', top: 6, right: 8, fontSize: 11, letterSpacing: 1, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  podiumInfo: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: 4, alignItems: 'center' },
  podiumName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 12, textAlign: 'center' },
  podiumDivider: { alignSelf: 'stretch', height: 1, backgroundColor: colors.border, marginVertical: 2 },
  podiumPoints: { color: colors.text, fontFamily: fonts.heading, fontSize: 14 },
  ptsUnit: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 11 },
  // Tabla del 4º para abajo.
  tableHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, marginTop: spacing.sm },
  headText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  row: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  rank: { width: 26, color: colors.text, fontFamily: fonts.heading, fontSize: 15, textAlign: 'center' },
  moveBox: { width: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1 },
  moveText: { fontSize: 12, fontWeight: '700' },
  move: { width: 34, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  rowName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  points: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  details: { borderTopWidth: 1, borderTopColor: colors.border, padding: spacing.md, gap: spacing.sm },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  resultPoints: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  discarded: { color: colors.textMuted, textDecorationLine: 'line-through' },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  level: { flexDirection: 'row', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
  levelName: { color: colors.text, fontSize: 13 },
  levelCoef: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
