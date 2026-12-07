/**
 * Vender en MSAIL: se pide la tienda (la aprueba el equipo), se conecta Stripe para cobrar, se cargan las formas de
 * entrega y los productos. Los productos se ven en la Tienda cuando la tienda está aprobada y con los cobros listos.
 *
 * Las piezas están en components/store: SellerSetup (pedir o editar), SellerStatus y SellerCatalog.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getMyProducts, getMySeller, type MyProduct, type MySeller } from '@/api/store';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Screen } from '@/components/Screen';
import { MyProducts, ShippingOptions } from '@/components/store/SellerCatalog';
import { SellerForm, SellIntro } from '@/components/store/SellerSetup';
import { SellerStatus } from '@/components/store/SellerStatus';
import { colors, fonts, radius, spacing, typography } from '@/theme';

export default withAuth(SellerScreen);

function SellerScreen() {
  const { t } = useTranslation();
  // Stripe vuelve a esta pantalla con ?stripe=done al terminar (o abandonar) la carga de datos.
  const { stripe } = useLocalSearchParams<{ stripe?: string }>();
  // undefined = cargando; null = todavía no tiene tienda.
  const [seller, setSeller] = useState<MySeller | null | undefined>(undefined);
  const [products, setProducts] = useState<MyProduct[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    getMySeller()
      .then((data) => {
        setSeller(data);
        if (data) getMyProducts().then(setProducts).catch(() => {});
      })
      .catch(setError);
  }, []);
  // Al volver de cargar o editar un producto, o de Stripe.
  useFocusEffect(load);

  if (error && seller === undefined) {
    return (
      <Screen>
        <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
      </Screen>
    );
  }
  if (seller === undefined) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      </Screen>
    );
  }
  if (seller === null || editing) {
    return (
      <Screen>
        {seller === null ? <SellIntro /> : null}
        <SellerForm
          seller={seller}
          onSaved={(data) => {
            setSeller(data);
            setEditing(false);
          }}
          onCancel={seller ? () => setEditing(false) : undefined}
        />
      </Screen>
    );
  }

  const hasSales = seller.status === 'approved' || seller.status === 'suspended';
  return (
    <Screen>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{seller.name}</Text>
          <Text style={typography.caption}>{[seller.city, seller.country_name].filter(Boolean).join(', ')}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => setEditing(true)} hitSlop={8}>
          <Text style={styles.link}>{t('store.editShop')}</Text>
        </Pressable>
      </View>

      <SellerStatus seller={seller} returnedFromStripe={stripe === 'done'} />

      {hasSales ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/store/orders', params: { role: 'seller' } })}
          style={({ pressed }) => [styles.salesLink, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="receipt-outline" size={18} color={colors.primary} />
          <Text style={[styles.link, { flex: 1 }]}>{t('store.sales')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}

      {/* Una tienda rechazada no carga entregas ni productos. */}
      {seller.status !== 'rejected' ? (
        <>
          <ShippingOptions seller={seller} onChange={load} />
          <MyProducts products={products} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  salesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
