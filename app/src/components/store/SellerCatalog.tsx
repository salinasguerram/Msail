/**
 * Lo que el vendedor carga en su panel: las formas de entrega (envío con precio o retiro en mano) y sus productos.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { createShipping, deleteShipping, updateShipping, type MyProduct, type MySeller, type ShippingKind } from '@/api/store';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { useDialogs } from '@/components/Dialogs';
import { ProductImage, useMoney } from '@/components/StoreParts';
import { TextField } from '@/components/TextField';
import { colors, radius, spacing, typography } from '@/theme';

/** Título de sección con un enlace «+ Agregar» a la derecha. */
function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={typography.label}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.link}>+ {action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Formas de entrega: cada una se puede pausar o borrar, y se suman con el formulario de abajo. */
export function ShippingOptions({ seller, onChange }: { seller: MySeller; onChange: () => void }) {
  const { t } = useTranslation();
  const money = useMoney();
  const { confirm, notify } = useDialogs();
  const [adding, setAdding] = useState(false);
  const fail = (e: unknown) => notify(errorMessage(e, t), 'error');

  async function remove(id: number) {
    if (await confirm({ title: t('store.deleteDelivery'), confirmLabel: t('store.delete'), destructive: true })) {
      deleteShipping(id).then(onChange).catch(fail);
    }
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeader title={t('store.deliveryOptions')} action={adding ? undefined : t('store.addDelivery')} onAction={() => setAdding(true)} />
      {!seller.shipping_options.length && !adding ? (
        <Card>
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('store.noDelivery')}</Text>
        </Card>
      ) : null}
      {seller.shipping_options.map((o) => (
        <View key={o.id} style={[styles.row, !o.is_active && { opacity: 0.5 }]}>
          <Ionicons name={o.kind === 'pickup' ? 'hand-left-outline' : 'cube-outline'} size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={typography.body}>{o.name}</Text>
            <Text style={typography.caption}>{[Number(o.price) ? money(o.price, 'USD') : t('store.free'), o.days].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={o.is_active ? t('store.pause') : t('store.activate')}
            hitSlop={8}
            onPress={() => updateShipping(o.id, { is_active: !o.is_active }).then(onChange).catch(fail)}
          >
            <Ionicons name={o.is_active ? 'pause-circle-outline' : 'play-circle-outline'} size={22} color={colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('store.delete')} hitSlop={8} onPress={() => remove(o.id)}>
            <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      {adding ? (
        <NewShippingForm
          onDone={() => {
            setAdding(false);
            onChange();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
    </View>
  );
}

/** Nueva forma de entrega: envío o retiro, nombre, precio (USD; vacío = gratis) y demora. */
function NewShippingForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const { notify } = useDialogs();
  const [kind, setKind] = useState<ShippingKind>('shipping');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      // Se acepta la coma decimal («12,50»).
      await createShipping({ kind, name: name.trim(), price: price.replace(',', '.') || '0', days: days.trim(), is_active: true });
      onDone();
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <ChipGroup>
        <Chip label={t('store.kind.shipping')} selected={kind === 'shipping'} onPress={() => setKind('shipping')} />
        <Chip label={t('store.kind.pickup')} selected={kind === 'pickup'} onPress={() => setKind('pickup')} />
      </ChipGroup>
      <TextField
        label={t('store.deliveryName')}
        value={name}
        onChangeText={setName}
        placeholder={kind === 'pickup' ? t('store.pickupNameHint') : t('store.shippingNameHint')}
      />
      <TextField label={t('store.priceUsd')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
      <TextField label={t('store.deliveryDays')} value={days} onChangeText={setDays} placeholder={t('store.deliveryDaysHint')} />
      <Button title={t('store.addDelivery')} onPress={add} loading={busy} disabled={!name.trim()} />
      <Button title={t('store.cancel')} variant="ghost" onPress={onCancel} />
    </Card>
  );
}

/** Mis productos, con el botón para cargar uno nuevo. Cada fila abre el formulario para editarlo. */
export function MyProducts({ products }: { products: MyProduct[] }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeader title={t('store.products')} action={t('store.newProduct')} onAction={() => router.push('/store/product-form')} />
      {!products.length ? (
        <Card>
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('store.noProducts')}</Text>
        </Card>
      ) : null}
      {products.map((product) => (
        <MyProductRow key={product.id} product={product} />
      ))}
    </View>
  );
}

/** Foto, nombre, precio, stock y estado (publicado, pausado u oculto por MSAIL con el motivo). */
function MyProductRow({ product }: { product: MyProduct }) {
  const { t } = useTranslation();
  const money = useMoney();
  const state = product.is_hidden ? t('store.hiddenByMsail') : product.is_active ? t('store.published') : t('store.paused');
  const stateColor = product.is_hidden ? colors.danger : product.is_active ? colors.success : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/store/product-form', params: { id: String(product.id) } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
    >
      <ProductImage uri={product.photos[0]?.image ?? null} category={product.category} style={styles.thumb} iconSize={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '600' }]} numberOfLines={1}>
          {product.title}
        </Text>
        <Text style={typography.caption}>
          {money(product.price, product.currency)} · {product.stock === null ? t('store.noLimit') : t('store.stockLeft', { count: product.stock })}
        </Text>
        <Text style={[typography.caption, { color: stateColor }]}>
          {state}
          {product.is_hidden && product.hidden_reason ? ` · ${product.hidden_reason}` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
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
  thumb: { width: 52, height: 52 },
});
