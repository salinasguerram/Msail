/**
 * Buscador y filtros de la pestaña Eventos: la caja de búsqueda, «Próximas / En vivo / Siguiendo» y, al tocar el
 * botón de filtros, el tipo de regata, país, clase, club y mes.
 *
 * Los países y clubes se piden acá mismo (los clubes, del país elegido).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getCountries, searchClubs, type Club, type Country } from '@/api/catalogs';
import { EVENT_TYPES, type EventFilters, type EventType, type EventWhen } from '@/api/events';
import { useBoatClasses } from '@/api/useBoatClasses';
import { Chip } from '@/components/Chip';
import { SelectField } from '@/components/SelectField';
import { monthLabel } from '@/components/events/EventCards';
import { colors, radius, spacing } from '@/theme';

/** Las pasadas van en la sección Resultados. */
const WHEN: EventWhen[] = ['upcoming', 'live', 'following'];

/** Si hay algún filtro puesto además de «cuándo» (para resaltar el botón y ofrecer «Borrar filtros»). */
export function hasActiveFilters(filters: EventFilters) {
  return Boolean(filters.q || filters.type || filters.country || filters.club || filters.boatClass || filters.month);
}

/** 'AAAA-MM' de los próximos 12 meses (o de los últimos 12, para las pasadas). */
function monthOptions(when: EventWhen, language: string) {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + (when === 'past' ? -i : i), 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: monthLabel(d, language) };
  });
}

type Props = {
  filters: EventFilters;
  onChange: (patch: Partial<EventFilters>) => void;
  /** Texto de la caja de búsqueda (se aplica a los filtros con una pausa, desde la pantalla). */
  search: string;
  onSearch: (text: string) => void;
  /** En Resultados no se elige «cuándo»: son siempre las pasadas. */
  showWhen: boolean;
};

export function EventFiltersBar({ filters, onChange, search, onSearch, showWhen }: Props) {
  const { t, i18n } = useTranslation();
  const classes = useBoatClasses();
  const [open, setOpen] = useState(false);
  const [countries, setCountries] = useState<Country[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const active = hasActiveFilters(filters);
  const months = useMemo(() => monthOptions(filters.when, i18n.language), [filters.when, i18n.language]);

  // Los nombres de los países vienen en el idioma de la app.
  useEffect(() => {
    getCountries()
      .then(setCountries)
      .catch(() => {});
  }, [i18n.language]);

  // Los clubes se filtran por el país elegido (si hay uno).
  useEffect(() => {
    searchClubs({ country: filters.country ?? null })
      .then(setClubs)
      .catch(() => setClubs([]));
  }, [filters.country]);

  return (
    <>
      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={onSearch}
            placeholder={t('calendar.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            accessibilityLabel={t('calendar.search')}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => onChange({ q: search.trim() || null })}
          />
          {search ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('calendar.clearSearch')} hitSlop={10} onPress={() => onSearch('')}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={t('calendar.filters')}
          onPress={() => setOpen((v) => !v)}
          style={[styles.filterButton, (open || active) && { borderColor: colors.primary }]}
        >
          <Ionicons name="options-outline" size={20} color={active ? colors.primary : colors.text} />
        </Pressable>
      </View>

      {showWhen ? (
        <View style={styles.segment} role="tablist">
          {WHEN.map((when) => {
            const selected = filters.when === when;
            return (
              <Pressable
                key={when}
                role="tab"
                aria-selected={selected}
                onPress={() => onChange({ when, month: null })}
                style={[styles.segmentItem, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && { color: '#fff' }]}>{t(`calendar.${when}`)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {!open ? null : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.types}>
            <Chip label={t('calendar.allTypes')} selected={!filters.type} onPress={() => onChange({ type: null })} />
            {EVENT_TYPES.map((type) => (
              <Chip
                key={type}
                label={t(`calendar.types.${type}`)}
                selected={filters.type === type}
                onPress={() => onChange({ type: filters.type === type ? null : (type as EventType) })}
              />
            ))}
          </ScrollView>

          <View style={styles.filters}>
            <View style={styles.filter}>
              <SelectField
                label={t('calendar.country')}
                value={filters.country ?? null}
                placeholder={t('calendar.anyCountry')}
                options={countries.map((c) => ({ value: c.iso_code, label: c.name }))}
                onChange={(v) => onChange({ country: v, club: null })}
              />
            </View>
            <View style={styles.filter}>
              <SelectField
                label={t('calendar.boatClass')}
                value={filters.boatClass ?? null}
                placeholder={t('calendar.anyClass')}
                options={classes.map((c) => ({ value: c.slug, label: c.name }))}
                onChange={(v) => onChange({ boatClass: v })}
              />
            </View>
            <View style={styles.filter}>
              <SelectField
                label={t('calendar.club')}
                value={filters.club ? String(filters.club) : null}
                placeholder={t('calendar.anyClub')}
                options={clubs.map((c) => ({ value: String(c.id), label: c.name, hint: c.city }))}
                onChange={(v) => onChange({ club: v ? Number(v) : null })}
              />
            </View>
            <View style={styles.filter}>
              <SelectField
                label={t('calendar.month')}
                value={filters.month ?? null}
                placeholder={t('calendar.anyMonth')}
                options={months}
                onChange={(v) => onChange({ month: v })}
              />
            </View>
          </View>
        </>
      )}
    </>
  );
}

const box = { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface } as const;

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  search: { ...box, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.md },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: spacing.sm },
  filterButton: { ...box, width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  segment: { ...box, flexDirection: 'row', padding: spacing.xs, gap: spacing.xs },
  segmentItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segmentSelected: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontWeight: '700' },
  types: { gap: spacing.sm, paddingRight: spacing.lg },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  filter: { flexBasis: '45%', flexGrow: 1, minWidth: 150 },
});
