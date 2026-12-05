import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getProduct, startStoreCheckout, type ProductDetail } from '@/api/store';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PremiumButton, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { openExternal, ProductImage, useMoney } from '@/components/StoreParts';
import { colors, fonts, radius, spacing, typography } from '@/theme';

const MAX_QUANTITY = 20;

/** Producto de la Tienda: fotos, para qué clases sirve, formas de entrega y la compra con Stripe. */
export default function ProductScreen() {
  const { t } = useTranslation();
  const money = useMoney();
  const { user } = useAuth();
  const locked = usePremiumLocked();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [photo, setPhoto] = useState(0);
  const [shipping, setShipping] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getProduct(id)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        setShipping(data.shipping_options[0]?.id ?? null);
      })
      .catch((e) => active && setError(e));
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <Screen>
        <Card style={{ alignItems: 'center' }}>
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
          <Button title={t('store.backToStore')} variant="ghost" onPress={() => router.replace('/store')} />
        </Card>
      </Screen>
    );
  }
  if (!product) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      </Screen>
    );
  }

  const option = product.shipping_options.find((o) => o.id === shipping);
  const maxQuantity = Math.min(MAX_QUANTITY, product.stock ?? MAX_QUANTITY);
  const total = Number(product.price) * quantity + Number(option?.price ?? 0);
  const images = product.photos.map((p) => p.image);

  const buy = async () => {
    if (!user) {
      router.push({ pathname: '/login', params: { next: `/store/product/${product.id}` } });
      return;
    }
    if (!option) return;
    setBusy(true);
    setNotice(null);
    try {
      openExternal((await startStoreCheckout({ product: product.id, quantity, shipping_option: option.id })).url);
    } catch (e) {
      setNotice(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  // Por qué no se puede comprar (en orden: de ejemplo, sin stock, sin entregas, pagos sin habilitar).
  const blocked = product.seller.is_demo
    ? t('store.demoProduct')
    : !product.in_stock
      ? t('store.outOfStock')
      : !product.shipping_options.length
        ? t('store.noShipping')
        : !product.can_buy
          ? t('store.paymentsSoon')
          : null;

  return (
    <Screen>
      <ProductImage uri={images[photo] ?? null} category={product.category} style={styles.mainImage} iconSize={64} />
      {images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {images.map((uri, index) => (
            <Pressable
              key={uri}
              accessibilityRole="button"
              accessibilityLabel={t('store.photoN', { n: index + 1 })}
              onPress={() => setPhoto(index)}
              style={[styles.thumb, index === photo && { borderColor: colors.primary }]}
            >
              <ProductImage uri={uri} category={product.category} style={{ width: '100%', height: '100%' }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={{ gap: spacing.xs }}>
        <Text style={styles.title}>{product.title}</Text>
        <Text style={styles.price}>{money(product.price, product.currency)}</Text>
        <View style={styles.tags}>
          {product.boat_classes.length ? (
            product.boat_classes.map((c) => (
              <View key={c.slug} style={styles.tag}>
                <Text style={styles.tagText}>{c.name}</Text>
              </View>
            ))
          ) : (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{t('store.anyBoat')}</Text>
            </View>
          )}
          <View style={[styles.tag, { borderColor: colors.border }]}>
            <Text style={[styles.tagText, { color: colors.textMuted }]}>{t(`store.categories.${product.category}`)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.seller}>
        <Ionicons name="storefront-outline" size={20} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.body, { fontWeight: '700' }]}>{product.seller.name}</Text>
          <Text style={typography.caption}>{[product.seller.city, product.seller.country_name].filter(Boolean).join(', ')}</Text>
        </View>
        <Ionicons name="shield-checkmark" size={18} color={colors.success} accessibilityLabel={t('store.verifiedSeller')} />
      </View>

      {product.description ? <Text style={typography.body}>{product.description}</Text> : null}

      {product.shipping_options.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={typography.label}>{t('store.delivery')}</Text>
          {product.shipping_options.map((o) => {
            const selected = o.id === shipping;
            return (
              <Pressable
                key={o.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setShipping(o.id)}
                style={[styles.option, selected && { borderColor: colors.primary }]}
              >
                <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? colors.primary : colors.textMuted} />
                <Ionicons name={o.kind === 'pickup' ? 'hand-left-outline' : 'cube-outline'} size={18} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={typography.body}>{o.name}</Text>
                  {o.days ? <Text style={typography.caption}>{o.days}</Text> : null}
                </View>
                <Text style={[typography.body, { fontWeight: '700' }]}>
                  {Number(o.price) ? money(o.price, product.currency) : t('store.free')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {locked ? (
        // Sin Premium el anuncio se ve entero, pero en vez de Comprar va Hazte Premium.
        <View style={{ gap: spacing.sm }}>
          <PremiumButton title={t('premium.gate.buy')} />
          <Text style={[typography.caption, { textAlign: 'center' }]}>{t('premium.gate.storeText')}</Text>
        </View>
      ) : !blocked ? (
        <Card style={{ gap: spacing.md }}>
          <View style={styles.row}>
            <Text style={typography.body}>{t('store.quantity')}</Text>
            <View style={styles.stepper}>
              <StepButton icon="remove" label={t('store.less')} disabled={quantity <= 1} onPress={() => setQuantity((q) => q - 1)} />
              <Text style={styles.quantity}>{quantity}</Text>
              <StepButton icon="add" label={t('store.more')} disabled={quantity >= maxQuantity} onPress={() => setQuantity((q) => q + 1)} />
            </View>
          </View>
          {product.stock !== null ? <Text style={typography.caption}>{t('store.stockLeft', { count: product.stock })}</Text> : null}
          <View style={styles.row}>
            <Text style={[typography.body, { fontWeight: '700' }]}>{t('store.total')}</Text>
            <Text style={styles.price}>{money(total, product.currency)}</Text>
          </View>
          <Button title={user ? t('store.buy') : t('store.loginToBuy')} onPress={buy} loading={busy} />
          <View style={styles.secure}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={[typography.caption, { flex: 1 }]}>{t('store.securePayment')}</Text>
          </View>
        </Card>
      ) : (
        <Card>
          <Text style={[typography.body, { textAlign: 'center', color: colors.warning }]}>{blocked}</Text>
        </Card>
      )}

      {notice ? <Text style={[typography.body, { textAlign: 'center', color: colors.warning }]}>{notice}</Text> : null}
    </Screen>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: 'add' | 'remove'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.step, disabled && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mainImage: { width: '100%', aspectRatio: 4 / 3 },
  thumb: { width: 64, height: 64, borderRadius: radius.sm, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  title: { color: colors.text, fontFamily: fonts.heading, fontSize: 22 },
  price: { color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginTop: spacing.xs },
  tag: { borderWidth: 1, borderColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  tagText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  seller: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  step: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  quantity: { color: colors.text, fontSize: 17, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  secure: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
});
