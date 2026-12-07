/**
 * Ranking deportivo de MSAIL: por temporada, tipo de barco, clase, división (Abierta, Femenina, Sub-17...) y país.
 * Se calcula con los resultados oficiales de las regatas: puntos por puesto según el tamaño de la flota y el nivel
 * de la regata, sumando los mejores resultados de la temporada.
 *
 * Sin Premium se ve el podio; la tabla completa queda borrosa (y el servidor solo manda los tres primeros).
 * Las piezas están en components/ranking y la carga en api/useRanking.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Division } from '@/api/ranking';
import { useRankingOptions, useRankingTable } from '@/api/useRanking';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PremiumGate, usePremiumLocked } from '@/components/Premium';
import { Podium, RankingRow, RankingRules, TableHead } from '@/components/ranking/RankingBoard';
import { Dropdown, Pills } from '@/components/ranking/RankingControls';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';

/** «Todos los tipos de barco». */
const ALL = 'all';
const PODIUM = 3;

export default function RankingScreen() {
  const { t } = useTranslation();
  const locked = usePremiumLocked();
  const { user } = useAuth();
  // null = la temporada actual (la que diga el servidor).
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);
  const [category, setCategory] = useState<string>(ALL);
  const [boatClass, setBoatClass] = useState<string | null>(null);
  const [division, setDivision] = useState<Division>('open');
  // «Mundial» o «Por país» (como en los bocetos): el país sale del perfil o, si no, el primero con resultados.
  const [scope, setScope] = useState<'world' | 'country'>('world');
  const [pickedCountry, setPickedCountry] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // La fila abierta (con sus regatas) y la explicación de los puntos.
  const [open, setOpen] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const { options, error, retry } = useRankingOptions(pickedSeason);
  const season = pickedSeason ?? options?.season ?? null;

  // Lo elegido se acomoda a lo que hay: si la clase no existe en ese tipo de barco, va la primera; igual la división.
  const categories = useMemo(() => [...new Set(options?.classes.map((c) => c.category) ?? [])], [options]);
  const classes = useMemo(() => options?.classes.filter((c) => category === ALL || c.category === category) ?? [], [options, category]);
  const current = classes.find((c) => c.slug === boatClass) ?? classes[0] ?? null;
  const divisions = current?.divisions ?? [];
  const currentDivision = divisions.includes(division) ? division : (divisions[0] ?? 'open');

  const countries = options?.countries ?? [];
  const defaultCountry = countries.find((c) => c.iso === user?.country)?.iso ?? countries[0]?.iso ?? null;
  const country = scope === 'country' ? (pickedCountry ?? defaultCountry) : null;
  const countryName = countries.find((c) => c.iso === country)?.name ?? '';

  const table = useRankingTable({ season: season ?? undefined, boatClass: current?.slug, division: currentDivision, country });
  const entries = table.entries;

  if (error && !options) {
    return (
      <Screen>
        <Card style={{ alignItems: 'center' }}>
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
          <Button title={t('profile.retry')} variant="ghost" onPress={retry} />
        </Card>
      </Screen>
    );
  }

  const seasons = options ? [...new Set(options.seasons.length ? options.seasons : [season!])].sort((x, y) => y - x) : [];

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
              options={seasons.map((y) => ({ value: String(y), label: String(y) }))}
              onChange={(year) => {
                setPickedSeason(Number(year));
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

          {countries.length ? (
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
              options={countries.map((c) => ({ value: c.iso, label: c.name, flag: c.iso }))}
              onChange={(iso) => {
                setPickedCountry(iso);
                setOpen(null);
              }}
            />
          ) : null}

          {table.failed ? (
            <Card style={{ alignItems: 'center' }}>
              <Text style={typography.caption}>{t('ranking.loadError')}</Text>
              <Button title={t('profile.retry')} variant="ghost" onPress={table.retry} />
            </Card>
          ) : !entries ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
          ) : !entries.length ? (
            <Card>
              <Text style={typography.caption}>{t('ranking.noEntries')}</Text>
            </Card>
          ) : (
            <>
              <Podium entries={entries.slice(0, PODIUM)} />
              <PremiumGate locked={locked} title={t('premium.gate.rankingTitle')} text={t('premium.gate.rankingText')}>
                <TableHead />
                <View style={styles.table}>
                  {entries.slice(PODIUM).map((entry) => (
                    <RankingRow
                      key={entry.key}
                      entry={entry}
                      open={open === entry.key}
                      onToggle={() => setOpen(open === entry.key ? null : entry.key)}
                    />
                  ))}
                </View>
              </PremiumGate>
            </>
          )}

          {locked ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: rulesOpen }}
              onPress={() => setRulesOpen((v) => !v)}
              style={styles.rulesToggle}
            >
              <Text style={styles.rulesToggleText}>{t('ranking.howLink')}</Text>
              <Ionicons name={rulesOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.primary} />
            </Pressable>
          )}
          {rulesOpen && !locked ? <RankingRules rules={options.rules} /> : null}
        </>
      )}
    </Screen>
  );
}

const box = { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface } as const;

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  demoBadge: { ...box, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  demoBadgeText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, zIndex: 20 },
  filterButton: { ...box, width: 42, height: 40, alignItems: 'center', justifyContent: 'center' },
  segment: { ...box, flexDirection: 'row', padding: 4, gap: 4 },
  segmentItem: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 13 },
  table: { gap: spacing.sm },
  rulesToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  rulesToggleText: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14, textDecorationLine: 'underline' },
});
