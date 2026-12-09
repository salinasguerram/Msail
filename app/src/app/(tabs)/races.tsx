/**
 * Pestaña Eventos, como la maqueta B de Miguel: el planeta de fondo, el buscador, las pestañas Class · Países · Clubes
 * y hasta 8 regatas destacadas del año (mundiales, continentales y nacionales primero, o las que se marquen en el
 * panel). Al elegir una clase, un país o un club se ven las destacadas de esa vista.
 *
 * «Buscar más regatas» abre la lista completa (Premium) con los filtros elegidos: components/events/EventSearch.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import type { EventFilters, EventScope } from '@/api/events';
import { BrowseTabs, ClassCatalog, ClubList, CountryList, FeaturedList, SearchBox, type BrowseTab } from '@/components/events/EventsBrowse';
import { EventSearch } from '@/components/events/EventSearch';
import { Screen } from '@/components/Screen';
import { colors, fonts } from '@/theme';

export default function RacesScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<BrowseTab | null>(null);
  const [scope, setScope] = useState<EventScope | null>(null);
  // Desde noviembre casi todo el año ya pasó: arranca mostrando el calendario del año que viene.
  const [year, setYear] = useState(() => {
    const now = new Date();
    return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
  });
  const [query, setQuery] = useState('');
  // La lista completa, con los filtros con los que se abrió.
  const [search, setSearch] = useState<EventFilters | null>(null);

  const chooseTab = (next: BrowseTab | null) => {
    setTab(next);
    setScope(null);
    setQuery('');
  };
  const choose = (next: EventScope) => {
    setScope(next);
    setQuery('');
  };

  // Lo que se buscó o eligió pasa a la lista completa: las de ese año (próximas, o las pasadas si el año terminó).
  const openSearch = (q?: string) =>
    setSearch({
      when: year < new Date().getFullYear() ? 'past' : 'upcoming',
      year,
      q: q?.trim() || null,
      boatClass: scope?.kind === 'class' ? scope.value : null,
      country: scope?.kind === 'country' ? scope.value : null,
      club: scope?.kind === 'club' ? scope.value : null,
    });

  if (search) {
    return (
      <Screen>
        <EventSearch initial={search} onBack={() => setSearch(null)} />
      </Screen>
    );
  }

  // Sin pestaña (o con una vista elegida) el buscador busca regatas; en las pestañas, filtra su lista.
  const catalog = scope ? null : tab;
  const placeholder = {
    class: t('eventsHome.searchClass'),
    countries: t('eventsHome.searchCountry'),
    clubs: t('eventsHome.searchClub'),
  };

  return (
    <Screen>
      <Text style={styles.title}>{t('tabs.events')}</Text>
      <SearchBox
        value={query}
        onChange={setQuery}
        onSubmit={catalog ? undefined : () => query.trim() && openSearch(query)}
        placeholder={catalog ? placeholder[catalog] : t('eventsHome.searchAll')}
      />
      <BrowseTabs tab={tab} onChange={chooseTab} />

      {catalog === 'class' ? (
        <ClassCatalog query={query} onPick={(bc) => choose({ kind: 'class', value: bc.slug, label: bc.name })} />
      ) : catalog === 'countries' ? (
        <CountryList query={query} onPick={(c) => choose({ kind: 'country', value: c.iso_code, label: c.name })} />
      ) : catalog === 'clubs' ? (
        <ClubList query={query} onPick={(club) => choose({ kind: 'club', value: club.id, label: club.name })} />
      ) : (
        <FeaturedList
          scope={scope}
          year={year}
          onYear={setYear}
          onMore={() => openSearch(query)}
          onBack={scope ? () => setScope(null) : undefined}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Como el título de la Tienda.
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
});
