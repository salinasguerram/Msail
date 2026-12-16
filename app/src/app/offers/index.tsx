/**
 * Ofertas (gratis): avisos de trabajo, venta de barcos, salidas a navegar y proyectos náuticos que publican los
 * navegantes. Se filtran por tipo, país y texto. Desde acá se publica un aviso y se entra a «Mis avisos».
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getOfferFilterOptions, getOffers, OFFER_ICONS, OFFER_KINDS, type OfferFilterOptions, type OfferFilters, type OfferKind, type OfferSummary } from '@/api/offers';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { OfferRow } from '@/components/offers/OfferParts';
import { Screen } from '@/components/Screen';
import { SelectField } from '@/components/SelectField';
import { colors, fonts, radius, spacing, typography } from '@/theme';

const SEARCH_DEBOUNCE_MS = 350;
const EMPTY: OfferFilterOptions = { kinds: [], countries: [] };

export default function OffersScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ kind?: string }>();
  const initialKind = OFFER_KINDS.includes(params.kind as OfferKind) ? (params.kind as OfferKind) : null;
  const [filters, setFilters] = useState<OfferFilters>({ kind: initialKind });
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<OfferFilterOptions>(EMPTY);

  useEffect(() => {
    getOfferFilterOptions().then(setOptions).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => ((f.q ?? '') === search.trim() ? f : { ...f, q: search.trim() || null }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const counts = Object.fromEntries(options.kinds.map((k) => [k.value, k.count]));
  const hasFilters = Boolean(filters.q || filters.kind || filters.country);
  const publish = () => (user ? router.push('/offers/form') : router.push({ pathname: '/login', params: { next: '/offers/form' } }));

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <Text style={styles.title}>{t('offers.title')}</Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>{t('offers.intro')}</Text>
      </View>

      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button title={t('offers.publish')} onPress={publish} />
        </View>
        {user ? (
          <View style={{ flex: 1 }}>
            <Button title={t('offers.mine')} variant="secondary" onPress={() => router.push('/offers/mine')} />
          </View>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kinds}>
        {OFFER_KINDS.map((kind) => {
          const selected = filters.kind === kind;
          return (
            <Pressable
              key={kind}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              onPress={() => setFilters((f) => ({ ...f, kind: selected ? null : kind }))}
              style={({ pressed }) => [styles.kind, selected && styles.kindSelected, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name={OFFER_ICONS[kind]} size={22} color={selected ? '#fff' : colors.primary} />
              <Text style={[styles.kindText, selected && { color: '#fff' }]} numberOfLines={2}>
                {t(`offers.kindsPlural.${kind}`)}
              </Text>
              <Text style={[styles.count, selected && { color: '#fff' }]}>{counts[kind] ?? 0}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('offers.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          accessibilityLabel={t('offers.search')}
          autoCorrect={false}
          returnKeyType="search"
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('calendar.clearSearch')} hitSlop={10} onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <SelectField
        label={t('calendar.country')}
        value={filters.country ?? null}
        placeholder={t('calendar.anyCountry')}
        options={options.countries}
        onChange={(v) => setFilters((f) => ({ ...f, country: v }))}
      />

      <Results
        key={JSON.stringify(filters)}
        filters={filters}
        hasFilters={hasFilters}
        onClear={() => {
          setSearch('');
          setFilters({});
        }}
        onPublish={publish}
      />
    </Screen>
  );
}

function Results({ filters, hasFilters, onClear, onPublish }: { filters: OfferFilters; hasFilters: boolean; onClear: () => void; onPublish: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<OfferSummary[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const fetchPage = useCallback(
    (next: number) =>
      getOffers(filters, next)
        .then((data) => {
          setItems((list) => (next === 1 ? data.results : [...list, ...data.results]));
          setCount(data.count);
          setPage(next);
          setHasMore(!!data.next);
          setError(null);
        })
        .catch(setError)
        .finally(() => setLoading(false)),
    [filters],
  );

  useEffect(() => {
    fetchPage(1);
  }, [fetchPage]);

  return (
    <>
      <View style={styles.summary}>
        <Text style={typography.caption}>{loading && !items.length ? ' ' : t('offers.found', { count })}</Text>
        {hasFilters ? (
          <Pressable accessibilityRole="button" onPress={onClear} hitSlop={8}>
            <Text style={styles.link}>{t('calendar.clearFilters')}</Text>
          </Pressable>
        ) : null}
      </View>

      {!loading && !error && items.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="pricetags-outline" size={28} color={colors.textMuted} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{hasFilters ? t('offers.noResults') : t('offers.empty')}</Text>
          {!hasFilters ? <Button title={t('offers.publishFirst')} variant="secondary" onPress={onPublish} /> : null}
        </Card>
      ) : null}

      {items.map((item) => (
        <OfferRow key={item.id} offer={item} />
      ))}

      {error ? <Text style={{ color: colors.danger }}>{errorMessage(error, t)}</Text> : null}
      {loading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.lg }} /> : null}
      {hasMore && !loading ? (
        <Button
          title={t('gallery.more')}
          variant="secondary"
          onPress={() => {
            setLoading(true);
            fetchPage(page + 1);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  kinds: { gap: spacing.sm, paddingVertical: 2 },
  kind: {
    width: 112,
    gap: 4,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  kindSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  kindText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  count: { color: colors.textMuted, fontSize: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: spacing.sm },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
