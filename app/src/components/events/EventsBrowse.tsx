/**
 * Piezas de la portada de Eventos (maqueta B de Miguel): buscador, pestañas Class · Países · Clubes, las regatas
 * destacadas del año y los catálogos de clases (con índice A–Z), países y clubes.
 *
 * El planeta queda de fondo (lo pone la app detrás de todas las pantallas).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getCountries, getCountriesWithEvents, searchClubs, type Club, type Country } from '@/api/catalogs';
import { getFeaturedEvents, type EventScope, type FeaturedEvents } from '@/api/events';
import type { BoatClass } from '@/api/profiles';
import { useBoatClasses } from '@/api/useBoatClasses';
import { Button } from '@/components/Button';
import { shortDates } from '@/components/events/EventCards';
import { SelectField } from '@/components/SelectField';
import { useScrollToView, type ViewHandle } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { plain } from '@/utils/text';

export type BrowseTab = 'class' | 'countries' | 'clubs';
const TABS: BrowseTab[] = ['class', 'countries', 'clubs'];

/** Clases a mano en «Acceso rápido» (las que más usa la comunidad de MSAIL). */
const QUICK_CLASSES = ['j24', 'j70', 'optimist'];
const CATEGORY_ORDER = ['dinghy', 'keelboat', 'multihull', 'offshore', 'foiling', 'board'] as const;
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Carga algo que depende de `key` (filtros, año, idioma). Mientras llega la respuesta de la clave actual, `data` es
 * null: así no se ve por un instante la lista de la vista anterior.
 */
function useLoad<T>(key: string, load: () => Promise<T>, delay = 0) {
  const [state, setState] = useState<{ key: string; data?: T; error?: boolean }>({ key: '' });
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      load()
        .then((data) => active && setState({ key, data }))
        .catch(() => active && setState({ key, error: true }));
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // La clave resume todo lo que usa `load`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = state.key === key;
  return { data: current ? (state.data ?? null) : null, error: current && !!state.error };
}

/** Solo letras y números: así «J24», «J-24» y «J/24» encuentran la misma clase. */
const compact = (text: string) => plain(text).replace(/[^a-z0-9]/g, '');

/* ------------------------------------------------------------------ buscador y pestañas */

export function SearchBox({
  value,
  onChange,
  onSubmit,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  placeholder: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.search}>
      <Ionicons name="search" size={18} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.searchInput}
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('calendar.clearSearch')} hitSlop={8} onPress={() => onChange('')}>
          <Ionicons name="close-circle" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function BrowseTabs({ tab, onChange }: { tab: BrowseTab | null; onChange: (tab: BrowseTab | null) => void }) {
  const { t } = useTranslation();
  const labels: Record<BrowseTab, string> = {
    class: t('eventsHome.tabs.class'),
    countries: t('eventsHome.tabs.countries'),
    clubs: t('eventsHome.tabs.clubs'),
  };
  return (
    <View style={styles.tabs} role="tablist">
      {TABS.map((key) => {
        const selected = tab === key;
        return (
          <Pressable
            key={key}
            role="tab"
            aria-selected={selected}
            // Tocar la pestaña elegida vuelve a los destacados.
            onPress={() => onChange(selected ? null : key)}
            style={({ pressed }) => [styles.tab, selected && styles.tabSelected, pressed && !selected && { opacity: 0.7 }]}
          >
            <Text style={[styles.tabText, selected && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {labels[key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ filas */

function ListRow({ title, subtitle, onPress, accessibilityLabel }: { title: string; subtitle?: string; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: 'rgba(120,160,230,0.12)' }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function SectionTitle({ children, right, onBack }: { children: ReactNode; right?: ReactNode; onBack?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.sectionHead}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('eventsHome.back')} hitSlop={10} onPress={onBack}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      ) : null}
      <Text style={styles.sectionTitle} numberOfLines={2}>
        {children}
      </Text>
      {right}
    </View>
  );
}

function Status({ loading, error, empty }: { loading: boolean; error: boolean; empty: string | null }) {
  const { t } = useTranslation();
  if (loading) return <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.lg }} />;
  if (error) return <Text style={styles.empty}>{t('eventsHome.loadError')}</Text>;
  return empty ? <Text style={styles.empty}>{empty}</Text> : null;
}

/* ------------------------------------------------------------------ destacados */

export function FeaturedList({
  scope,
  year,
  onYear,
  onMore,
  onBack,
}: {
  scope: EventScope | null;
  year: number;
  onYear: (year: number) => void;
  onMore: () => void;
  onBack?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const scopeKey = scope ? `${scope.kind}:${scope.value}` : 'all';
  const { data, error } = useLoad<FeaturedEvents>(`${year}|${scopeKey}|${i18n.language}`, () => getFeaturedEvents(year, scope));

  // El año actual y el siguiente siempre se ofrecen, más los años con regatas en esta vista.
  const now = new Date().getFullYear();
  const years = Array.from(new Set([now, now + 1, year, ...(data?.years ?? [])])).sort((a, b) => a - b);

  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle
        onBack={onBack}
        right={
          <SelectField
            compact
            label={t('eventsHome.year')}
            value={String(year)}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            onChange={(value) => value && onYear(Number(value))}
          />
        }
      >
        {scope ? scope.label : t('eventsHome.featured')}
      </SectionTitle>
      <View style={styles.list}>
        {(data?.results ?? []).map((event) => {
          const { days, month } = shortDates(event, i18n.language);
          const place = [event.city, event.country_name].filter(Boolean).join(', ');
          return (
            <ListRow
              key={event.id}
              title={event.name}
              subtitle={`${days} ${month} · ${place}`}
              onPress={() => router.push({ pathname: '/events/[slug]', params: { slug: event.slug } })}
            />
          );
        })}
      </View>
      <Status loading={!data && !error} error={error} empty={data && data.results.length === 0 ? t('eventsHome.noFeatured', { year }) : null} />
      <Button title={t('eventsHome.moreRegattas')} variant="secondary" onPress={onMore} />
    </View>
  );
}

/* ------------------------------------------------------------------ clases */

function groupKey(name: string) {
  const first = name.trim().charAt(0).toUpperCase();
  return /[0-9]/.test(first) ? '0–9' : plain(first).toUpperCase();
}

const INDEX = ['0–9', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

export function ClassCatalog({ query, onPick }: { query: string; onPick: (boatClass: BoatClass) => void }) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  const [category, setCategory] = useState<string | null>(null);
  const scrollToView = useScrollToView();
  const groupRefs = useRef(new Map<string, ViewHandle | null>());

  const categoryLabels: Record<(typeof CATEGORY_ORDER)[number], string> = {
    dinghy: t('ranking.categories.dinghy'),
    keelboat: t('ranking.categories.keelboat'),
    multihull: t('ranking.categories.multihull'),
    offshore: t('ranking.categories.offshore'),
    foiling: t('ranking.categories.foiling'),
    board: t('ranking.categories.board'),
  };
  const categories = CATEGORY_ORDER.filter((c) => classes.some((bc) => bc.category === c));

  const visible = useMemo(() => {
    const q = compact(query);
    return classes
      .filter((bc) => (!category || bc.category === category) && (!q || compact(bc.name).includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [classes, category, query]);

  const groups = useMemo(() => {
    const map = new Map<string, BoatClass[]>();
    for (const bc of visible) {
      const key = groupKey(bc.name);
      map.set(key, [...(map.get(key) ?? []), bc]);
    }
    return INDEX.filter((key) => map.has(key)).map((key) => ({ key, items: map.get(key)! }));
  }, [visible]);

  const quick = QUICK_CLASSES.map((slug) => classes.find((bc) => bc.slug === slug)).filter((bc): bc is BoatClass => !!bc);
  const showQuick = !query.trim() && !category && quick.length > 0;

  return (
    <View style={{ gap: spacing.md }}>
      <Text style={styles.sectionTitle}>{t('eventsHome.classesTitle')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.pills, { flexWrap: 'nowrap', paddingRight: spacing.lg }]}>
        {[null, ...categories].map((c) => {
          const selected = category === c;
          return (
            <Pressable
              key={c ?? 'all'}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setCategory(c)}
              style={[styles.pill, selected && styles.pillSelected]}
            >
              <Text style={[styles.pillText, selected && { color: '#fff' }]}>{c ? categoryLabels[c] : t('eventsHome.allCategories')}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {showQuick ? (
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.subTitle}>{t('eventsHome.quickAccess')}</Text>
          <View style={styles.list}>
            {quick.map((bc) => (
              <ListRow key={bc.slug} title={bc.name} onPress={() => onPick(bc)} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: spacing.xs }}>
        <Text style={styles.subTitle}>{t('eventsHome.allClasses')}</Text>
        <View style={styles.catalog}>
          <View style={{ flex: 1 }}>
            {groups.map((group) => (
              <View key={group.key} ref={(el) => void groupRefs.current.set(group.key, el)}>
                <Text style={styles.groupLetter}>{group.key}</Text>
                <View style={styles.list}>
                  {group.items.map((bc) => (
                    <ListRow key={bc.slug} title={bc.name} onPress={() => onPick(bc)} />
                  ))}
                </View>
              </View>
            ))}
            <Status
              loading={classes.length === 0}
              error={false}
              empty={classes.length > 0 && groups.length === 0 ? t('eventsHome.noClasses', { q: query.trim() }) : null}
            />
          </View>
          {/* Índice A–Z: lleva hasta la letra; las letras sin clases quedan apagadas. */}
          <View style={styles.index}>
            {INDEX.map((key) => {
              const enabled = groups.some((g) => g.key === key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={t('eventsHome.jumpTo', { letter: key })}
                  disabled={!enabled}
                  hitSlop={{ left: 10, right: 6 }}
                  onPress={() => scrollToView(groupRefs.current.get(key) ?? null)}
                >
                  <Text style={[styles.indexLetter, !enabled && { opacity: 0.3 }]}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ países */

type When = 'any' | 'week' | 'weekend';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Hoy hasta el domingo; o el sábado y domingo de esta semana (si ya es fin de semana, desde hoy). */
function range(when: Exclude<When, 'any'>) {
  const today = new Date();
  const day = today.getDay(); // 0 domingo … 6 sábado
  const sunday = new Date(today);
  sunday.setDate(today.getDate() + ((7 - day) % 7));
  if (when === 'week') return { from: iso(today), to: iso(sunday) };
  const saturday = new Date(sunday);
  saturday.setDate(sunday.getDate() - 1);
  return { from: iso(day === 0 || day === 6 ? today : saturday), to: iso(sunday) };
}

export function CountryList({ query, onPick }: { query: string; onPick: (country: Country) => void }) {
  const { t, i18n } = useTranslation();
  const [when, setWhen] = useState<When>('any');
  const { data: countries, error } = useLoad<Country[]>(`${when}|${i18n.language}`, () =>
    when === 'any' ? getCountries() : getCountriesWithEvents(range(when).from, range(when).to),
  );

  const q = plain(query);
  const visible = (countries ?? []).filter((c) => !q || plain(c.name).includes(q));
  const labels: Record<When, string> = { any: t('eventsHome.anyDate'), week: t('eventsHome.thisWeek'), weekend: t('eventsHome.thisWeekend') };
  const empty =
    countries && visible.length === 0
      ? q
        ? t('eventsHome.noCountriesSearch', { q: query.trim() })
        : when === 'week'
          ? t('eventsHome.noCountriesWeek')
          : t('eventsHome.noCountriesWeekend')
      : null;

  return (
    <View style={{ gap: spacing.md }}>
      <Text style={styles.sectionTitle}>{t('eventsHome.countriesTitle')}</Text>
      <View style={styles.pills}>
        {(['any', 'week', 'weekend'] as When[]).map((key) => {
          const selected = when === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setWhen(key)}
              style={[styles.pill, selected && styles.pillSelected]}
            >
              <Text style={[styles.pillText, selected && { color: '#fff' }]}>{labels[key]}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.list}>
        {visible.map((country) => (
          <ListRow key={country.iso_code} title={country.name} onPress={() => onPick(country)} />
        ))}
      </View>
      <Status loading={!countries && !error} error={error} empty={empty} />
    </View>
  );
}

/* ------------------------------------------------------------------ clubes */

export function ClubList({ query, onPick }: { query: string; onPick: (club: Club) => void }) {
  const { t, i18n } = useTranslation();
  const [country, setCountry] = useState<string | null>(null);
  const countries = useLoad<Country[]>(i18n.language, getCountries).data ?? [];
  // Busca mientras se escribe, con una pausa; con un país elegido se traen todos sus clubes.
  const { data: clubs, error } = useLoad<Club[]>(
    `${query.trim()}|${country ?? ''}`,
    () => searchClubs({ search: query, country, all: true }),
    SEARCH_DEBOUNCE_MS,
  );

  const countryName = (code: string) => countries.find((c) => c.iso_code === code)?.name ?? code;

  return (
    <View style={{ gap: spacing.md }}>
      <SectionTitle
        right={
          <SelectField
            compact
            label={t('eventsHome.clubCountry')}
            value={country}
            placeholder={t('eventsHome.anyCountry')}
            options={countries.map((c) => ({ value: c.iso_code, label: c.name }))}
            onChange={setCountry}
          />
        }
      >
        {t('eventsHome.clubsTitle')}
      </SectionTitle>
      <View style={styles.list}>
        {(clubs ?? []).map((club) => (
          <ListRow
            key={club.id}
            title={club.name}
            subtitle={[club.city, country ? null : countryName(club.country)].filter(Boolean).join(', ')}
            onPress={() => onPick(club)}
          />
        ))}
      </View>
      <Status loading={!clubs && !error} error={error} empty={clubs && clubs.length === 0 ? t('eventsHome.noClubs') : null} />
    </View>
  );
}

// Mismos tamaños que el resto de la app: buscador y pills como en la Tienda, pestañas como Regatas/Resultados.
const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: spacing.sm },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.45)',
    backgroundColor: 'rgba(11,23,48,0.85)',
  },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.xs, borderRadius: radius.pill },
  tabSelected: { backgroundColor: colors.primary },
  tabText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionTitle: { flex: 1, minWidth: 0, ...typography.heading },
  subTitle: { ...typography.label, marginTop: spacing.xs },
  list: { borderTopWidth: 1, borderTopColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowTitle: { ...typography.body, fontWeight: '600' },
  rowSubtitle: typography.caption,
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  pillSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  catalog: { flexDirection: 'row', gap: spacing.sm },
  groupLetter: { ...typography.label, marginTop: spacing.md, marginBottom: spacing.xs },
  index: { alignItems: 'center', gap: 1, paddingTop: spacing.md },
  indexLetter: { color: colors.textMuted, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  empty: { ...typography.caption, textAlign: 'center', paddingVertical: spacing.lg },
});
