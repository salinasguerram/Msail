import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { getMyProfile } from '@/api/profiles';
import {
  getProducts,
  getStoreOptions,
  STORE_CATEGORIES,
  type ProductFilters,
  type ProductSummary,
  type StoreOptions,
} from '@/api/store';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { DemoNotice } from '@/components/DemoNotice';
import { PremiumBadge, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { CATEGORY_ICONS, ProductImage, useMoney } from '@/components/StoreParts';
import { colors, fonts, radius, spacing, typography } from '@/theme';

const SEARCH_DEBOUNCE_MS = 350;
// Ancho máximo del contenido de las pantallas (Screen) en la web.
const CONTENT_MAX = 720;

/**
 * Tienda (marketplace): equipo náutico de tiendas y velerías aprobadas por MSAIL. Lo propio de la vela es la clase:
 * cada producto dice para qué clases sirve y la tienda arranca mostrando lo de tu clase.
 */
export default function StoreScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Sin Premium la Tienda se mira, pero vender (y comprar) es para Premium.
  const locked = usePremiumLocked();
  const [options, setOptions] = useState<StoreOptions | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [filters, setFilters] = useState<ProductFilters>({});
  const [search, setSearch] = useState('');
  const [myClasses, setMyClasses] = useState<string[]>([]);

  // Las opciones y, si hay sesión, tus clases (del perfil de navegante): la tuya queda elegida al entrar.
  const userId = user?.id;
  useEffect(() => {
    let active = true;
    const classes = userId ? getMyProfile().then((p) => p.boat_classes, () => [] as string[]) : Promise.resolve([] as string[]);
    Promise.all([getStoreOptions(), classes])
      .then(([data, mine]) => {
        if (!active) return;
        setOptions(data);
        setMyClasses(mine);
        const first = data.classes.find((c) => mine.includes(c.slug));
        if (first) setFilters((f) => (f.boatClass === undefined ? { ...f, boatClass: first.slug } : f));
      })
      .catch((e) => active && setError(e));
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => ((f.q ?? '') === search.trim() ? f : { ...f, q: search.trim() || null }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const sellLabel = !options?.seller_status ? t('store.sell') : t('store.myShop');

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="bag-handle" size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('store.title')}</Text>
          <Text style={typography.caption}>{t('store.subtitle')}</Text>
        </View>
      </View>

      <View style={styles.links}>
        {user ? <LinkPill icon="receipt-outline" label={t('store.myOrders')} onPress={() => router.push('/store/orders')} /> : null}
        <LinkPill
          icon="storefront-outline"
          label={sellLabel}
          onPress={() =>
            locked
              ? router.push('/premium')
              : user
                ? router.push('/store/seller')
                : router.push({ pathname: '/login', params: { next: '/store/seller' } })
          }
        />
        {locked ? <PremiumBadge locked style={{ alignSelf: 'center' }} /> : null}
      </View>

      {options?.has_demo ? <DemoNotice text={t('store.demo')} /> : null}

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('store.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          accessibilityLabel={t('store.search')}
          autoCorrect={false}
          returnKeyType="search"
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('calendar.clearSearch')} hitSlop={10} onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {error && !options ? (
        <Card style={{ alignItems: 'center' }}>
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
          <Button
            title={t('profile.retry')}
            variant="ghost"
            onPress={() => {
              setError(null);
              getStoreOptions().then(setOptions).catch(setError);
            }}
          />
        </Card>
      ) : !options ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      ) : (
        <>
          {/* Clases: la tuya primero. */}
          {options.classes.length ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={typography.label}>{t('store.forClass')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
                <Pill label={t('store.allClasses')} selected={!filters.boatClass} onPress={() => setFilters((f) => ({ ...f, boatClass: null }))} />
                {[...options.classes]
                  .sort((a, b) => Number(myClasses.includes(b.slug)) - Number(myClasses.includes(a.slug)))
                  .map((c) => (
                    <Pill
                      key={c.slug}
                      label={c.name}
                      mine={myClasses.includes(c.slug)}
                      selected={filters.boatClass === c.slug}
                      onPress={() => setFilters((f) => ({ ...f, boatClass: f.boatClass === c.slug ? null : c.slug }))}
                    />
                  ))}
              </ScrollView>
            </View>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {STORE_CATEGORIES.map((key) => {
              const total = options.categories.find((c) => c.key === key)?.total ?? 0;
              const selected = filters.category === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setFilters((f) => ({ ...f, category: selected ? null : key }))}
                  style={({ pressed }) => [styles.category, selected && styles.categorySelected, !total && !selected && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name={CATEGORY_ICONS[key]} size={22} color={selected ? '#fff' : colors.primary} />
                  <Text style={[styles.categoryText, selected && { color: '#fff' }]} numberOfLines={2}>
                    {t(`store.categories.${key}`)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Products key={JSON.stringify(filters)} filters={filters} />
        </>
      )}
    </Screen>
  );
}

function LinkPill({ icon, label, onPress }: { icon: 'receipt-outline' | 'storefront-outline'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.linkPill, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

function Pill({ label, selected, mine, onPress }: { label: string; selected: boolean; mine?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && { opacity: 0.7 }]}
    >
      {mine ? <Ionicons name="star" size={12} color={selected ? '#fff' : colors.warning} /> : null}
      <Text style={[styles.pillText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Products({ filters }: { filters: ProductFilters }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<ProductSummary[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const fetchPage = useCallback(
    (next: number) =>
      getProducts(filters, next)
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

  // 2 columnas en el celular, 3 en pantallas anchas.
  const inner = Math.min(width, CONTENT_MAX) - spacing.lg * 2;
  const columns = inner >= 520 ? 3 : 2;
  const cardWidth = Math.floor((inner - spacing.md * (columns - 1)) / columns);
  const hasFilters = Boolean(filters.q || filters.category || filters.boatClass);

  return (
    <>
      <Text style={typography.caption}>{loading && !items.length ? ' ' : t('store.found', { count })}</Text>
      {!loading && !error && items.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="bag-handle-outline" size={32} color={colors.primary} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{hasFilters ? t('store.noResults') : t('store.empty')}</Text>
        </Card>
      ) : null}
      <View style={styles.grid}>
        {items.map((item) => (
          <ProductCard key={item.id} product={item} width={cardWidth} />
        ))}
      </View>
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

function ProductCard({ product, width }: { product: ProductSummary; width: number }) {
  const { t } = useTranslation();
  const money = useMoney();
  const classes = product.boat_classes.map((c) => c.name).join(' · ');
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${product.title}, ${money(product.price, product.currency)}`}
      onPress={() => router.push({ pathname: '/store/product/[id]', params: { id: String(product.id) } })}
      style={({ pressed }) => [styles.card, { width }, pressed && { opacity: 0.85 }]}
    >
      <ProductImage uri={product.cover} category={product.category} style={{ width: '100%', aspectRatio: 1 }} />
      <View style={{ gap: 2, padding: spacing.sm }}>
        <Text style={styles.price}>{money(product.price, product.currency)}</Text>
        <Text style={[typography.body, { fontWeight: '600' }]} numberOfLines={2}>
          {product.title}
        </Text>
        <Text style={[typography.caption, { color: colors.primary }]} numberOfLines={1}>
          {classes || t('store.anyBoat')}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {product.seller.name}
        </Text>
        {!product.in_stock ? <Text style={[typography.caption, { color: colors.warning }]}>{t('store.outOfStock')}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(47,140,255,0.5)',
    backgroundColor: 'rgba(47,140,255,0.1)',
  },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  linkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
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
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: spacing.sm },
  pills: { gap: spacing.sm, paddingRight: spacing.lg },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  pillSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  category: {
    width: 96,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  categorySelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  categoryText: { color: colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  price: { color: colors.text, fontFamily: fonts.heading, fontSize: 17 },
});
