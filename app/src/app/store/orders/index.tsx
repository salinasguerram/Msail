import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getOrders, getStoreOptions, type Order } from '@/api/store';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { OrderStatusBadge, ProductImage, useMoney } from '@/components/StoreParts';
import { colors, radius, spacing, typography } from '@/theme';

export default withAuth(OrdersScreen);

/** Mis compras y, si tengo tienda, mis ventas. */
function OrdersScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ role?: string }>();
  const [role, setRole] = useState<'buyer' | 'seller'>(params.role === 'seller' ? 'seller' : 'buyer');
  const [isSeller, setIsSeller] = useState(params.role === 'seller');

  useEffect(() => {
    getStoreOptions()
      .then((o) => setIsSeller(o.seller_status === 'approved' || o.seller_status === 'suspended'))
      .catch(() => {});
  }, []);

  return (
    <Screen>
      {isSeller ? (
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['buyer', 'seller'] as const).map((key) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: role === key }}
              onPress={() => setRole(key)}
              style={[styles.tab, role === key && styles.tabActive]}
            >
              <Text style={[styles.tabText, role === key && { color: '#fff' }]}>{t(key === 'buyer' ? 'store.purchases' : 'store.sales')}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <OrderList key={role} role={role} />
    </Screen>
  );
}

function OrderList({ role }: { role: 'buyer' | 'seller' }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const [items, setItems] = useState<Order[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const fetchPage = useCallback(
    (next: number) =>
      getOrders(role, next)
        .then((data) => {
          setItems((list) => (next === 1 ? data.results : [...list, ...data.results]));
          setPage(next);
          setHasMore(!!data.next);
        })
        .catch(setError)
        .finally(() => setLoading(false)),
    [role],
  );
  useEffect(() => {
    fetchPage(1);
  }, [fetchPage]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      {!loading && !error && !items.length ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="receipt-outline" size={32} color={colors.primary} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{t(role === 'buyer' ? 'store.noPurchases' : 'store.noSales')}</Text>
          {role === 'buyer' ? <Button title={t('store.goShopping')} variant="ghost" onPress={() => router.push('/store')} /> : null}
        </Card>
      ) : null}
      {items.map((order) => {
        const first = order.items[0];
        return (
          <Pressable
            key={order.id}
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/store/orders/[id]', params: { id: String(order.id) } })}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
          >
            <ProductImage uri={first?.cover ?? null} category="other" style={styles.thumb} iconSize={22} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[typography.body, { fontWeight: '700' }]} numberOfLines={1}>
                {first ? `${first.quantity} × ${first.title}` : order.number}
              </Text>
              <Text style={typography.caption} numberOfLines={1}>
                {order.number} · {role === 'buyer' ? order.seller_name : order.ship_to_name} · {date(order.created_at)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <OrderStatusBadge status={order.status} role={order.role} />
                {order.has_claim ? <Text style={[typography.caption, { color: colors.danger }]}>{t('store.claimOpen')}</Text> : null}
              </View>
            </View>
            <Text style={[typography.body, { fontWeight: '700' }]}>
              {money(role === 'seller' ? (order.seller_payout ?? order.total) : order.total, order.currency)}
            </Text>
          </Pressable>
        );
      })}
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
  tabs: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.primary },
  tabText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  thumb: { width: 56, height: 56 },
});
