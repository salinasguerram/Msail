/**
 * Pestaña Eventos: el planeta arriba (con la regata elegida) y abajo la lista de regatas, con buscador y filtros.
 *
 * Dos secciones: «Regatas» (próximas, en vivo y las que sigo) y «Resultados» (las pasadas). La lista es Premium: sin
 * Premium se ve borrosa, con el cartel para suscribirse.
 *
 * Las piezas están en components/events (mapa, filtros, tarjetas) y la carga de la lista en api/useEventList.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { EventFilters, EventSummary } from '@/api/events';
import { className, useBoatClasses } from '@/api/useBoatClasses';
import { useEventList } from '@/api/useEventList';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EventRow, groupByMonth, HeroEvent } from '@/components/events/EventCards';
import { EventFiltersBar, hasActiveFilters } from '@/components/events/EventFiltersBar';
import { EventsMap, withPlace } from '@/components/events/EventsMap';
import { PremiumGate, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';

type Section = 'regattas' | 'results';
// Los tracks de cada carrera se ven dentro de la página de la regata (como pidió Miguel).
const SECTIONS: Section[] = ['regattas', 'results'];
const SEARCH_DEBOUNCE_MS = 350;

// Sin filtros, el mensaje vacío depende de la pestaña (ej. "No hay regatas en curso en este momento").
const EMPTY_MESSAGE = {
  upcoming: 'calendar.emptyUpcoming',
  live: 'calendar.emptyLive',
  past: 'calendar.emptyPast',
  following: 'calendar.emptyFollowing',
} as const;

export default function RacesScreen() {
  const { t, i18n } = useTranslation();
  const locked = usePremiumLocked();
  const { user } = useAuth();
  const classes = useBoatClasses();
  const [section, setSection] = useState<Section>('regattas');
  const [filters, setFilters] = useState<EventFilters>({ when: 'upcoming' });
  const [search, setSearch] = useState('');

  // "Siguiendo" necesita sesión: sin ella se muestra la invitación a entrar.
  const needsLogin = filters.when === 'following' && !user;
  const { events, count, nextPage, loading, loadingMore, error, loadMore } = useEventList(filters, !needsLogin);
  const ready = !needsLogin && !loading;

  // El planeta muestra un evento de la lista: el primero, o el que se elija con ‹ ›.
  const mappable = useMemo(() => withPlace(events), [events]);
  const [focusSlug, setFocusSlug] = useState<string | null>(null);
  const focused = mappable.find((e) => e.slug === focusSlug) ?? mappable[0] ?? null;

  // Busca mientras se escribe, esperando a que haya una pausa.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => ((f.q ?? '') === search.trim() ? f : { ...f, q: search.trim() || null }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const change = (patch: Partial<EventFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const hasFilters = hasActiveFilters(filters);

  const chooseSection = (next: Section) => {
    setSection(next);
    if (next === 'results') change({ when: 'past', month: null });
    else setFilters((f) => ({ ...f, when: f.when === 'past' ? 'upcoming' : f.when, month: null }));
  };

  // La tarjeta grande es el evento que muestra el planeta; las demás, abajo, agrupadas por mes.
  const hero: EventSummary | undefined = focused ?? events[0];
  const rest = events.filter((e) => e !== hero);

  return (
    <Screen>
      <EventsMap events={mappable} focused={focused} onFocus={setFocusSlug} />

      <View style={styles.heading}>
        <View style={styles.headingLine} />
        <Text style={styles.headingText}>{t('tabs.events')}</Text>
        <View style={styles.headingLine} />
      </View>

      <View style={styles.sections} role="tablist">
        {SECTIONS.map((key) => {
          const selected = section === key;
          return (
            <Pressable
              key={key}
              role="tab"
              aria-selected={selected}
              onPress={() => chooseSection(key)}
              style={[styles.sectionItem, selected && styles.sectionSelected]}
            >
              <Text style={[styles.sectionText, selected && { color: '#fff' }]}>{t(`calendar.sections.${key}`)}</Text>
            </Pressable>
          );
        })}
      </View>

      <PremiumGate locked={locked} title={t('premium.gate.eventsTitle')} text={t('premium.gate.eventsText')}>
        <EventFiltersBar filters={filters} onChange={change} search={search} onSearch={setSearch} showWhen={section === 'regattas'} />

        <View style={styles.summary}>
          <Text style={typography.caption}>{loading ? ' ' : t('calendar.count', { count })}</Text>
          {hasFilters ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                setSearch('');
                setFilters({ when: filters.when });
              }}
            >
              <Text style={styles.link}>{t('calendar.clearFilters')}</Text>
            </Pressable>
          ) : null}
        </View>

        {needsLogin ? (
          <Card style={{ alignItems: 'center' }}>
            <Ionicons name="star-outline" size={28} color={colors.primary} />
            <Text style={[typography.body, { textAlign: 'center' }]}>{t('calendar.followingLogin')}</Text>
            <Button title={t('calendar.signIn')} onPress={() => router.push({ pathname: '/login', params: { next: '/races' } })} />
          </Card>
        ) : null}

        {!needsLogin && loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} /> : null}

        {ready && error ? (
          <Card style={{ alignItems: 'center' }}>
            <Text style={typography.caption}>{t('calendar.loadError')}</Text>
            <Text style={[typography.caption, { color: colors.danger }]}>{errorMessage(error, t)}</Text>
            {/* Una copia de los mismos filtros vuelve a pedir la lista. */}
            <Button title={t('profile.retry')} variant="ghost" onPress={() => setFilters({ ...filters })} />
          </Card>
        ) : null}

        {ready && !error && events.length === 0 ? (
          <Card style={{ alignItems: 'center' }}>
            <Text style={typography.caption}>
              {filters.q ? t('calendar.noSearchResults', { q: filters.q }) : hasFilters ? t('calendar.empty') : t(EMPTY_MESSAGE[filters.when])}
            </Text>
          </Card>
        ) : null}

        {ready && hero ? <HeroEvent event={hero} /> : null}

        {ready &&
          groupByMonth(rest, i18n.language).map((group) => (
            <View key={group.key} style={{ gap: spacing.sm }}>
              <Text style={typography.label}>{group.label}</Text>
              {group.items.map((event) => (
                <EventRow key={event.id} event={event} classLabel={(slug) => className(classes, slug)} />
              ))}
            </View>
          ))}

        {!loading && nextPage ? <Button title={t('calendar.loadMore')} variant="secondary" onPress={loadMore} loading={loadingMore} /> : null}
      </PremiumGate>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headingLine: { flex: 1, height: 1, backgroundColor: '#2fd4e0', opacity: 0.6 },
  headingText: { color: colors.text, fontFamily: fonts.display, fontSize: 30 },
  sections: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.45)',
    backgroundColor: 'rgba(11,23,48,0.85)',
  },
  sectionItem: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 2, borderRadius: radius.pill },
  sectionSelected: { backgroundColor: colors.primary },
  sectionText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
