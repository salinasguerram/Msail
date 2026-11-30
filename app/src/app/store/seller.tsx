import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getCountries } from '@/api/catalogs';
import {
  applySeller,
  createShipping,
  deleteShipping,
  getMyProducts,
  getMySeller,
  openSellerStripe,
  updateSeller,
  updateShipping,
  type MyProduct,
  type MySeller,
  type SellerInput,
  type ShippingKind,
} from '@/api/store';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { useDialogs } from '@/components/Dialogs';
import { Screen } from '@/components/Screen';
import { SelectField, type SelectOption } from '@/components/SelectField';
import { openExternal, ProductImage, useMoney } from '@/components/StoreParts';
import { TextField } from '@/components/TextField';
import { colors, fonts, radius, spacing, typography } from '@/theme';

export default withAuth(SellerScreen);

/**
 * Vender en MSAIL: se pide la tienda (la aprueba el equipo), se conecta Stripe para cobrar, se cargan las formas de
 * entrega y los productos. Los productos se ven en la Tienda cuando la tienda está aprobada y con los cobros listos.
 */
function SellerScreen() {
  const { t } = useTranslation();
  const { stripe } = useLocalSearchParams<{ stripe?: string }>();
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

  const approved = seller.status === 'approved';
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

      <StatusCard seller={seller} returnedFromStripe={stripe === 'done'} />

      {approved || seller.status === 'suspended' ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/store/orders', params: { role: 'seller' } })}
          style={({ pressed }) => [styles.rowLink, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="receipt-outline" size={18} color={colors.primary} />
          <Text style={[styles.link, { flex: 1 }]}>{t('store.sales')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}

      {seller.status !== 'rejected' ? (
        <>
          <Shipping seller={seller} onChange={load} />
          <View style={{ gap: spacing.sm }}>
            <View style={styles.sectionHeader}>
              <Text style={typography.label}>{t('store.products')}</Text>
              <Pressable accessibilityRole="button" onPress={() => router.push('/store/product-form')} hitSlop={8}>
                <Text style={styles.link}>+ {t('store.newProduct')}</Text>
              </Pressable>
            </View>
            {!products.length ? (
              <Card>
                <Text style={[typography.body, { textAlign: 'center' }]}>{t('store.noProducts')}</Text>
              </Card>
            ) : null}
            {products.map((product) => (
              <MyProductRow key={product.id} product={product} />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function SellIntro() {
  const { t } = useTranslation();
  const steps = [
    { icon: 'storefront-outline' as const, text: t('store.intro.apply') },
    { icon: 'card-outline' as const, text: t('store.intro.stripe') },
    { icon: 'pricetags-outline' as const, text: t('store.intro.products') },
    { icon: 'cash-outline' as const, text: t('store.intro.paid') },
  ];
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={styles.title}>{t('store.sellTitle')}</Text>
      <Text style={[typography.body, { color: colors.textMuted }]}>{t('store.sellText')}</Text>
      <Card style={{ gap: spacing.md }}>
        {steps.map((step, i) => (
          <View key={step.icon} style={styles.introStep}>
            <View style={styles.introIcon}>
              <Ionicons name={step.icon} size={18} color={colors.primary} />
            </View>
            <Text style={[typography.body, { flex: 1 }]}>
              {i + 1}. {step.text}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

function SellerForm({ seller, onSaved, onCancel }: { seller: MySeller | null; onSaved: (s: MySeller) => void; onCancel?: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [countries, setCountries] = useState<SelectOption[]>([]);
  const [form, setForm] = useState<SellerInput>({
    name: seller?.name ?? '',
    description: seller?.description ?? '',
    country: seller?.country ?? user?.country ?? '',
    city: seller?.city ?? '',
    email: seller?.email ?? user?.email ?? '',
    phone: seller?.phone ?? '',
    website: seller?.website ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCountries()
      .then((list) => setCountries(list.map((c) => ({ value: c.iso_code, label: c.name }))))
      .catch(() => {});
  }, []);

  const set = (key: keyof SellerInput) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      onSaved(seller ? await updateSeller(form) : await applySeller(form));
    } catch (e) {
      const data = (e as { data?: Record<string, string[]> }).data;
      if (data && typeof data === 'object') {
        setErrors(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)])));
      }
      if (!data || 'detail' in data) setErrors((x) => ({ ...x, detail: errorMessage(e, t) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <TextField label={t('store.shopName')} value={form.name} onChangeText={set('name')} error={errors.name} />
      <TextField
        label={t('store.shopDescription')}
        value={form.description}
        onChangeText={set('description')}
        placeholder={t('store.shopDescriptionHint')}
        multiline
        style={{ minHeight: 90, paddingTop: spacing.md, textAlignVertical: 'top' }}
      />
      <SelectField label={t('calendar.country')} value={form.country || null} options={countries} onChange={(v) => set('country')(v ?? '')} error={errors.country} />
      <TextField label={t('store.city')} value={form.city} onChangeText={set('city')} />
      <TextField label={t('store.contactEmail')} value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
      <TextField label={t('store.phone')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <TextField label={t('store.website')} value={form.website} onChangeText={set('website')} autoCapitalize="none" error={errors.website} placeholder="https://" />
      {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : null}
      <Button title={seller ? t('store.saveShop') : t('store.applyShop')} onPress={save} loading={busy} disabled={!form.name.trim() || !form.country} />
      {onCancel ? <Button title={t('store.cancel')} variant="ghost" onPress={onCancel} /> : <Text style={[typography.caption, { textAlign: 'center' }]}>{t('store.applyHint')}</Text>}
    </Card>
  );
}

function StatusCard({ seller, returnedFromStripe }: { seller: MySeller; returnedFromStripe: boolean }) {
  const { t } = useTranslation();
  const { notify } = useDialogs();
  const [busy, setBusy] = useState(false);

  const stripe = async () => {
    setBusy(true);
    try {
      openExternal((await openSellerStripe()).url);
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (seller.status === 'pending') {
    return <Notice icon="time-outline" color={colors.warning} title={t('store.pendingTitle')} text={t('store.pendingText')} />;
  }
  if (seller.status === 'rejected' || seller.status === 'suspended') {
    return (
      <Notice
        icon="alert-circle-outline"
        color={colors.danger}
        title={t(seller.status === 'rejected' ? 'store.rejectedTitle' : 'store.suspendedTitle')}
        text={seller.review_note || t('store.contactUs')}
      />
    );
  }
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.statusRow}>
        <Ionicons
          name={seller.stripe_ready ? 'checkmark-circle' : 'card-outline'}
          size={24}
          color={seller.stripe_ready ? colors.success : colors.warning}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.body, { fontWeight: '700' }]}>
            {seller.stripe_ready ? t('store.stripeReady') : t('store.stripeMissing')}
          </Text>
          <Text style={typography.caption}>
            {seller.stripe_ready
              ? t('store.stripeReadyText', { commission: Number(seller.commission) })
              : returnedFromStripe
                ? t('store.stripeIncomplete')
                : t('store.stripeMissingText')}
          </Text>
        </View>
      </View>
      <Button title={seller.stripe_ready ? t('store.stripeDashboard') : t('store.stripeConnect')} variant={seller.stripe_ready ? 'secondary' : 'primary'} loading={busy} onPress={stripe} />
    </Card>
  );
}

function Notice({ icon, color, title, text }: { icon: 'time-outline' | 'alert-circle-outline'; color: string; title: string; text: string }) {
  return (
    <Card style={{ gap: spacing.xs, borderColor: color }}>
      <View style={styles.statusRow}>
        <Ionicons name={icon} size={22} color={color} />
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{title}</Text>
      </View>
      <Text style={typography.caption}>{text}</Text>
    </Card>
  );
}

function Shipping({ seller, onChange }: { seller: MySeller; onChange: () => void }) {
  const { t } = useTranslation();
  const money = useMoney();
  const { confirm, notify } = useDialogs();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<ShippingKind>('shipping');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      await createShipping({ kind, name: name.trim(), price: price.replace(',', '.') || '0', days: days.trim(), is_active: true });
      setAdding(false);
      setName('');
      setPrice('');
      setDays('');
      onChange();
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.sectionHeader}>
        <Text style={typography.label}>{t('store.deliveryOptions')}</Text>
        {!adding ? (
          <Pressable accessibilityRole="button" onPress={() => setAdding(true)} hitSlop={8}>
            <Text style={styles.link}>+ {t('store.addDelivery')}</Text>
          </Pressable>
        ) : null}
      </View>
      {!seller.shipping_options.length && !adding ? (
        <Card>
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('store.noDelivery')}</Text>
        </Card>
      ) : null}
      {seller.shipping_options.map((o) => (
        <View key={o.id} style={[styles.optionRow, !o.is_active && { opacity: 0.5 }]}>
          <Ionicons name={o.kind === 'pickup' ? 'hand-left-outline' : 'cube-outline'} size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={typography.body}>{o.name}</Text>
            <Text style={typography.caption}>
              {[Number(o.price) ? money(o.price, 'USD') : t('store.free'), o.days].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={o.is_active ? t('store.pause') : t('store.activate')}
            hitSlop={8}
            onPress={() => updateShipping(o.id, { is_active: !o.is_active }).then(onChange).catch((e) => notify(errorMessage(e, t), 'error'))}
          >
            <Ionicons name={o.is_active ? 'pause-circle-outline' : 'play-circle-outline'} size={22} color={colors.textMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('store.delete')}
            hitSlop={8}
            onPress={async () => {
              if (await confirm({ title: t('store.deleteDelivery'), confirmLabel: t('store.delete'), destructive: true })) {
                deleteShipping(o.id).then(onChange).catch((e) => notify(errorMessage(e, t), 'error'));
              }
            }}
          >
            <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      {adding ? (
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
          <Button title={t('store.cancel')} variant="ghost" onPress={() => setAdding(false)} />
        </Card>
      ) : null}
    </View>
  );
}

function MyProductRow({ product }: { product: MyProduct }) {
  const { t } = useTranslation();
  const money = useMoney();
  const state = product.is_hidden ? t('store.hiddenByMsail') : product.is_active ? t('store.published') : t('store.paused');
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/store/product-form', params: { id: String(product.id) } })}
      style={({ pressed }) => [styles.optionRow, pressed && { opacity: 0.85 }]}
    >
      <ProductImage uri={product.photos[0]?.image ?? null} category={product.category} style={styles.thumb} iconSize={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '600' }]} numberOfLines={1}>
          {product.title}
        </Text>
        <Text style={typography.caption}>
          {money(product.price, product.currency)} · {product.stock === null ? t('store.noLimit') : t('store.stockLeft', { count: product.stock })}
        </Text>
        <Text style={[typography.caption, { color: product.is_hidden ? colors.danger : product.is_active ? colors.success : colors.textMuted }]}>
          {state}
          {product.is_hidden && product.hidden_reason ? ` · ${product.hidden_reason}` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  rowLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  introStep: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  introIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(47,140,255,0.12)',
  },
  optionRow: {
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
