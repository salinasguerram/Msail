import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import {
  getOrders,
  getProducts,
  getStoreOptions,
  STORE_CATEGORIES,
  type ProductFilters,
  type ProductSummary,
  type StoreCategory,
  type StoreOptions,
} from '@/api/store';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { DemoNotice } from '@/components/DemoNotice';
import { PremiumBadge, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { SelectField } from '@/components/SelectField';
import { ProductImage, useMoney } from '@/components/StoreParts';
import { colors, fonts, radius, spacing, typography } from '@/theme';

const SEARCH_DEBOUNCE_MS = 350;
// Ancho máximo del contenido de las pantallas (Screen) en la web.
const CONTENT_MAX = 720;
// Productos por categoría en la portada (el resto, en «Ver todo»).
const SECTION_SIZE = 2;
const CATEGORY_KEYS = {
  sails: 'store.categories.sails',
  rigging: 'store.categories.rigging',
  hardware: 'store.categories.hardware',
  apparel: 'store.categories.apparel',
  electronics: 'store.categories.electronics',
  safety: 'store.categories.safety',
  spares: 'store.categories.spares',
  other: 'store.categories.other',
} as const;

/**
 * Tienda (marketplace), como la maqueta C de Miguel: arriba el acceso a tus compras, el buscador (productos o tiendas),
 * los filtros de categoría y país, y las categorías en pills. Sin filtros se ve una vitrina por categoría con «Ver
 * todo»; con un filtro o una búsqueda, la grilla completa.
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
  const [purchases, setPurchases] = useState<number | null>(null);

  const userId = user?.id;
  useEffect(() => {
    let active = true;
    getStoreOptions()
      .then((data) => active && setOptions(data))
      .catch((e) => active && setError(e));
    // Cuántas compras tenés (el botón de arriba a la derecha).
    if (userId) getOrders('buyer').then((page) => active && setPurchases(page.count), () => {});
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
  const categoryLabels = Object.fromEntries(STORE_CATEGORIES.map((key) => [key, t(CATEGORY_KEYS[key])])) as Record<StoreCategory, string>;
  // En los pills y en la vitrina, las categorías que tienen productos (todas, si todavía no hay ninguno).
  const withProducts = STORE_CATEGORIES.filter((key) => (options?.categories.find((c) => c.key === key)?.total ?? 0) > 0);
  const shown = withProducts.length ? withProducts : STORE_CATEGORIES;
  const browsing = !filters.q && !filters.category;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
          {t('store.title')}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => (user ? router.push('/store/orders') : router.push({ pathname: '/login', params: { next: '/store/orders' } }))}
          style={({ pressed }) => [styles.cart, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="cart-outline" size={18} color={colors.primary} />
          <Text style={styles.cartText} numberOfLines={1}>
            {t('store.purchases')}
            {purchases !== null ? ` · ${purchases}` : ''}
          </Text>
        </Pressable>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('store.searchProducts')}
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

      <View style={styles.filters}>
        <SelectField
          compact
          fill
          icon="layers-outline"
          label={t('store.categoriesLabel')}
          value={filters.category ?? null}
          placeholder={t('store.categoriesLabel')}
          options={shown.map((key) => ({ value: key, label: categoryLabels[key] }))}
          onChange={(value) => setFilters((f) => ({ ...f, category: (value as StoreCategory | null) ?? null }))}
        />
        <SelectField
          compact
          fill
          icon="location-outline"
          label={t('store.countriesLabel')}
          value={filters.country ?? null}
          placeholder={t('store.countriesLabel')}
          options={(options?.countries ?? []).map((c) => ({ value: c.iso_code, label: c.name, hint: t('store.found', { count: c.total }) }))}
          onChange={(value) => setFilters((f) => ({ ...f, country: value }))}
        />
      </View>

      <View style={styles.links}>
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            <Pill label={t('store.allCategories')} selected={!filters.category} onPress={() => setFilters((f) => ({ ...f, category: null }))} />
            {shown.map((key) => (
              <Pill
                key={key}
                label={categoryLabels[key]}
                selected={filters.category === key}
                onPress={() => setFilters((f) => ({ ...f, category: f.category === key ? null : key }))}
              />
            ))}
          </ScrollView>

          {browsing ? (
            withProducts.length ? (
              withProducts.map((key) => (
                <Section
                  key={`${key}|${filters.country ?? ''}`}
                  category={key}
                  label={categoryLabels[key]}
                  country={filters.country ?? null}
                  onSeeAll={() => setFilters((f) => ({ ...f, category: key }))}
                />
              ))
            ) : (
              <Products key={JSON.stringify(filters)} filters={filters} />
            )
          ) : (
            <Products key={JSON.stringify(filters)} filters={filters} />
          )}
        </>
      )}
    </Screen>
  );
}

/** Vitrina de una categoría: dos productos y «Ver todo». No se muestra si en ese país no hay de esa categoría. */
function Section({ category, label, country, onSeeAll }: { category: StoreCategory; label: string; country: string | null; onSeeAll: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<ProductSummary[] | null>(null);
  useEffect(() => {
    let active = true;
    getProducts({ category, country }, 1)
      .then((page) => active && setItems(page.results.slice(0, SECTION_SIZE)))
      .catch(() => active && setItems([]));
    return () => {
      active = false;
    };
  }, [category, country]);
  if (items && items.length === 0) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {label}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('store.seeAll')}: ${label}`} hitSlop={8} onPress={onSeeAll} style={styles.seeAll}>
          <Text style={styles.link}>{t('store.seeAll')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.primary} />
        </Pressable>
      </View>
      {items ? (
        <View style={styles.sectionRow}>
          {items.map((item) => (
            <MiniCard key={item.id} product={item} />
          ))}
          {/* Con un solo producto, la tarjeta no se estira a todo el ancho. */}
          {items.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
}

/** Tarjeta chica de la vitrina: foto a la izquierda, nombre y precio (en celulares angostos, foto arriba). */
function MiniCard({ product }: { product: ProductSummary }) {
  const money = useMoney();
  const price = money(product.price, product.currency);
  const stacked = useWindowDimensions().width < 380;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${product.title}, ${price}`}
      onPress={() => router.push({ pathname: '/store/product/[id]', params: { id: String(product.id) } })}
      style={({ pressed }) => [styles.mini, stacked && styles.miniStacked, pressed && { opacity: 0.85 }]}
    >
      <ProductImage
        uri={product.cover}
        category={product.category}
        iconSize={24}
        style={[styles.miniImage, stacked && styles.miniImageStacked]}
      />
      <View style={styles.miniText}>
        <Text style={styles.miniTitle} numberOfLines={2}>
          {product.title}
        </Text>
        <Text style={styles.miniPrice} numberOfLines={1} adjustsFontSizeToFit>
          {price}
        </Text>
      </View>
    </Pressable>
  );
}

function LinkPill({ icon, label, onPress }: { icon: 'storefront-outline'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.linkPill, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

function Pill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && { opacity: 0.7 }]}
    >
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
  const hasFilters = Boolean(filters.q || filters.category || filters.boatClass || filters.country);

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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  title: { flexShrink: 1, color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  cart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  cartText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  filters: { flexDirection: 'row', gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sectionTitle: { flex: 1, ...typography.heading, fontSize: 18 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionRow: { flexDirection: 'row', gap: spacing.sm },
  mini: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  miniImage: { width: '42%', maxWidth: 96, aspectRatio: 1, borderRadius: radius.sm },
  miniStacked: { flexDirection: 'column', alignItems: 'stretch' },
  miniImageStacked: { width: '100%', maxWidth: '100%', aspectRatio: 16 / 10 },
  miniText: { flex: 1, minWidth: 0, gap: 2 },
  miniTitle: { color: colors.text, fontSize: 14, fontWeight: '600', lineHeight: 18 },
  miniPrice: { color: colors.primary, fontFamily: fonts.heading, fontSize: 16 },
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
  searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: spacing.sm },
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  price: { color: colors.text, fontFamily: fonts.heading, fontSize: 17 },
});
