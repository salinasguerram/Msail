import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getRanking, getRankingOptions, type Division, type RankingEntry, type RankingOptions } from '@/api/ranking';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PremiumGate, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { flagUrl, sailingCode } from '@/utils/countries';

const MEDALS = ['#f5c542', '#c9d3e0', '#d9925b'];
const ALL = 'all';

/**
 * Ranking deportivo de MSAIL: por temporada, tipo de barco, clase, división (Abierta, Femenina, Sub-17...) y país.
 * Se calcula con los resultados oficiales de las regatas: puntos por puesto según el tamaño de la flota y el nivel
 * de la regata, sumando los mejores resultados de la temporada.
 */
export default function RankingScreen() {
  const { t } = useTranslation();
  const locked = usePremiumLocked();
  const [options, setOptions] = useState<RankingOptions | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [season, setSeason] = useState<number | null>(null);
  const [category, setCategory] = useState<string>(ALL);
  const [boatClass, setBoatClass] = useState<string | null>(null);
  const [division, setDivision] = useState<Division>('open');
  const { user } = useAuth();
  // «Mundial» o «Por país» (como en los bocetos): el país sale del perfil o, si no, el primero con resultados.
  const [scope, setScope] = useState<'world' | 'country'>('world');
  const [pickedCountry, setPickedCountry] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [table, setTable] = useState<{ key: string; entries: RankingEntry[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getRankingOptions(season ?? undefined)
      .then((data) => {
        if (!active) return;
        setOptions(data);
        if (season === null) setSeason(data.season);
      })
      .catch((e) => active && setError(e));
    return () => {
      active = false;
    };
  }, [season]);

  const categories = useMemo(() => [...new Set(options?.classes.map((c) => c.category) ?? [])], [options]);
  const classes = useMemo(() => options?.classes.filter((c) => category === ALL || c.category === category) ?? [], [options, category]);
  const current = classes.find((c) => c.slug === boatClass) ?? classes[0] ?? null;
  const divisions = current?.divisions ?? [];
  const currentDivision = divisions.includes(division) ? division : (divisions[0] ?? 'open');

  const countryOptions = options?.countries ?? [];
  const defaultCountry = countryOptions.find((c) => c.iso === user?.country)?.iso ?? countryOptions[0]?.iso ?? null;
  const country = scope === 'country' ? (pickedCountry ?? defaultCountry) : null;
  const countryName = countryOptions.find((c) => c.iso === country)?.name ?? '';

  const tableKey = current && season ? `${season}|${current.slug}|${currentDivision}|${country ?? ''}` : null;
  useEffect(() => {
    if (!tableKey || !current || !season) return undefined;
    let active = true;
    getRanking({ season, boatClass: current.slug, division: currentDivision, country })
      .then((data) => active && setTable({ key: tableKey, entries: data.entries }))
      .catch((e) => active && setError(e));
    return () => {
      active = false;
    };
  }, [tableKey, current, season, currentDivision, country]);

  const entries = table?.key === tableKey ? table.entries : null;

  if (error && !options) {
    return (
      <Screen>
        <Card style={{ alignItems: 'center' }}>
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
          <Button title={t('profile.retry')} variant="ghost" onPress={() => setError(null)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {country ? t('ranking.countryTitle', { country: countryName }) : t('ranking.worldTitle')}
        </Text>
        {options?.has_demo ? (
          <View style={styles.demoBadge} accessibilityLabel={t('ranking.demo')}>
            <Text style={styles.demoBadgeText}>{t('ranking.demoBadge')}</Text>
          </View>
        ) : null}
      </View>

      {!options || season === null ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      ) : !options.classes.length ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="podium-outline" size={32} color={colors.primary} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('ranking.empty', { season: options.season })}</Text>
        </Card>
      ) : (
        <>
          {/* Clase y temporada en desplegables; tipo de barco y división detrás del botón de filtros. */}
          <View style={styles.controls}>
            <Dropdown
              label={t('ranking.classLabel')}
              value={current?.slug ?? ''}
              options={classes.map((c) => ({ value: c.slug, label: c.name }))}
              onChange={(slug) => {
                setBoatClass(slug);
                setOpen(null);
              }}
              style={{ flex: 1.3 }}
            />
            <Dropdown
              label={t('ranking.seasonLabel')}
              value={String(season)}
              options={[...new Set(options.seasons.length ? options.seasons : [season])].sort((x, y) => y - x).map((y) => ({ value: String(y), label: String(y) }))}
              onChange={(year) => {
                setSeason(Number(year));
                setBoatClass(null);
                setOpen(null);
              }}
              style={{ flex: 1 }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('ranking.filters')}
              accessibilityState={{ expanded: filtersOpen }}
              onPress={() => setFiltersOpen((v) => !v)}
              style={[styles.filterButton, (filtersOpen || category !== ALL || currentDivision !== 'open') && { borderColor: colors.primary }]}
            >
              <Ionicons name="options-outline" size={20} color={colors.text} />
            </Pressable>
          </View>
          {filtersOpen ? (
            <View style={{ gap: spacing.sm }}>
              {categories.length > 1 ? (
                <Pills
                  items={[{ key: ALL, label: t('ranking.allTypes') }, ...categories.map((c) => ({ key: c, label: t(`ranking.categories.${c}`) }))]}
                  selected={category}
                  onSelect={(c) => {
                    setCategory(c);
                    setBoatClass(null);
                  }}
                />
              ) : null}
              {divisions.length > 1 ? (
                <Pills
                  items={divisions.map((d) => ({ key: d, label: t(`ranking.divisions.${d}`) }))}
                  selected={currentDivision}
                  onSelect={(d) => setDivision(d as Division)}
                />
              ) : null}
            </View>
          ) : null}

          {countryOptions.length ? (
            <View style={styles.segment} accessibilityRole="tablist">
              {(['world', 'country'] as const).map((key) => (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: scope === key }}
                  onPress={() => {
                    setScope(key);
                    setOpen(null);
                  }}
                  style={[styles.segmentItem, scope === key && styles.segmentActive]}
                >
                  <Text style={[styles.segmentText, scope === key && { color: '#fff' }]}>{t(key === 'world' ? 'ranking.world' : 'ranking.byCountry')}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {scope === 'country' && country ? (
            <Dropdown
              label={t('ranking.countryLabel')}
              value={country}
              options={countryOptions.map((c) => ({ value: c.iso, label: c.name, flag: c.iso }))}
              onChange={(iso) => {
                setPickedCountry(iso);
                setOpen(null);
              }}
            />
          ) : null}

          {!entries ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
          ) : !entries.length ? (
            <Card>
              <Text style={typography.caption}>{t('ranking.noEntries')}</Text>
            </Card>
          ) : (
            <>
              <Podium entries={entries.slice(0, 3)} />
              {/* Sin Premium se ve el podio; la tabla completa queda bloqueada. */}
              <PremiumGate locked={locked} title={t('premium.gate.rankingTitle')} text={t('premium.gate.rankingText')}>
              <View style={styles.tableHead}>
                <Text style={[styles.headText, { width: 64 }]}>{t('ranking.rankColumn')}</Text>
                <Text style={[styles.headText, { flex: 1 }]}>{t('ranking.sailorColumn')}</Text>
                <Text style={styles.headText}>{t('ranking.pointsColumn')}</Text>
              </View>
              <View style={styles.table}>
                {entries.slice(3).map((entry) => (
                  <Row key={entry.key} entry={entry} open={open === entry.key} onToggle={() => setOpen(open === entry.key ? null : entry.key)} />
                ))}
              </View>
              </PremiumGate>
            </>
          )}

          {locked ? null : (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: rulesOpen }} onPress={() => setRulesOpen((v) => !v)} style={styles.rulesToggle}>
            <Text style={styles.rulesToggleText}>{t('ranking.howLink')}</Text>
            <Ionicons name={rulesOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.primary} />
          </Pressable>
          )}
          {rulesOpen && !locked ? (
            <Card style={{ gap: spacing.sm }}>
              <Text style={typography.body}>{t('ranking.howPoints')}</Text>
              <Text style={typography.body}>{t('ranking.howBest', { count: options.rules.best_of, fleet: options.rules.min_fleet })}</Text>
              <View style={styles.levels}>
                {options.rules.levels.map((level) => (
                  <View key={level.key} style={styles.level}>
                    <Text style={styles.levelName}>{t(`ranking.levels.${level.key}`)}</Text>
                    <Text style={styles.levelCoef}>×{level.coefficient.toLocaleString(undefined, { maximumFractionDigits: 2 })}</Text>
                  </View>
                ))}
              </View>
              <Text style={typography.caption}>{t('ranking.howOfficial')}</Text>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

type DropdownOption = { value: string; label: string; flag?: string };

/** Desplegable compacto (clase, temporada, país): el valor elegido y, al tocarlo, la lista para cambiarlo. */
function Dropdown({
  label,
  value,
  options,
  onChange,
  style,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  style?: object;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={[{ zIndex: open ? 30 : 10 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? ''}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => [styles.dropButton, (open || pressed) && { borderColor: colors.primary }]}
      >
        {current?.flag ? <Image source={{ uri: flagUrl(current.flag) }} style={styles.flagBig} /> : null}
        <Text style={styles.dropText} numberOfLines={1}>
          {current?.label ?? ''}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <ScrollView style={styles.dropMenu} accessibilityRole="menu" nestedScrollEnabled>
          {options.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: option.value === value }}
              onPress={() => {
                setOpen(false);
                if (option.value !== value) onChange(option.value);
              }}
              style={({ pressed }) => [styles.dropOption, option.value === value && styles.dropOptionActive, pressed && { opacity: 0.8 }]}
            >
              {option.flag ? <Image source={{ uri: flagUrl(option.flag) }} style={styles.flagBig} /> : null}
              <Text style={[styles.dropOptionText, option.value === value && { color: '#fff' }]} numberOfLines={1}>
                {option.label}
              </Text>
              {option.value === value ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Pills({
  items,
  selected,
  onSelect,
  strong = false,
}: {
  items: { key: string; label: string }[];
  selected: string | null;
  onSelect: (key: string) => void;
  strong?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item.key)}
            style={[styles.pill, strong && styles.pillStrong, active && styles.pillActive]}
          >
            <Text style={[styles.pillText, strong && { fontSize: 14 }, active && { color: '#fff' }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function Flag({ iso }: { iso: string | null }) {
  if (!iso) return null;
  return (
    <View style={styles.flagRow}>
      <Image source={{ uri: flagUrl(iso) }} style={styles.flag} accessibilityIgnoresInvertColors />
      <Text style={styles.flagCode}>{sailingCode(iso)}</Text>
    </View>
  );
}

function formatPoints(points: number, language: string) {
  return points.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Los tres primeros en tarjetas: el 1º al medio, más grande y más arriba; estrellas 3, 2 y 1. */
function Podium({ entries }: { entries: RankingEntry[] }) {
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
                  <Text style={[styles.photoInitials, { color: medal }]}>{initials(entry.name)}</Text>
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

function Row({ entry, open, onToggle }: { entry: RankingEntry; open: boolean; onToggle: () => void }) {
  const { t, i18n } = useTranslation();
  return (
    <View style={[styles.row, open && { borderColor: colors.primary }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.rowMain}>
        <Text style={styles.rank}>{entry.rank}</Text>
        <Movement entry={entry} />
        <Avatar uri={entry.sailor?.avatar ?? null} initials={initials(entry.name)} size={32} />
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

function Movement({ entry }: { entry: RankingEntry }) {
  const { t } = useTranslation();
  if (entry.is_new) return <Text style={[styles.move, { color: colors.primary }]}>{t('ranking.new')}</Text>;
  if (!entry.movement) return <Text style={[styles.move, { color: colors.textMuted }]}>–</Text>;
  const up = entry.movement > 0;
  return (
    <View style={styles.moveBox} accessibilityLabel={t(up ? 'ranking.up' : 'ranking.down', { count: Math.abs(entry.movement) })}>
      <Ionicons name={up ? 'caret-up' : 'caret-down'} size={12} color={up ? colors.success : colors.danger} />
      <Text style={[styles.moveText, { color: up ? colors.success : colors.danger }]}>
        {up ? '+' : '−'}
        {Math.abs(entry.movement)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  demoBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  demoBadgeText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, zIndex: 20 },
  filterButton: {
    width: 42,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dropButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dropText: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  dropMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    maxHeight: 280,
    marginTop: 4,
    padding: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    elevation: 6,
  },
  dropOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.sm },
  dropOptionActive: { backgroundColor: colors.primary },
  dropOptionText: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  segment: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  segmentItem: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 13 },
  pills: { gap: spacing.sm },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillStrong: { paddingVertical: spacing.sm },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 13 },
  flagRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  flag: { width: 18, height: 12, borderRadius: 2 },
  flagBig: { width: 24, height: 16, borderRadius: 2 },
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
  table: { gap: spacing.sm },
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
  rulesToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  rulesToggleText: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14, textDecorationLine: 'underline' },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  level: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  levelName: { color: colors.text, fontSize: 13 },
  levelCoef: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
