/**
 * Pedir o editar la tienda: la explicación de cómo se vende en MSAIL (para quien todavía no tiene tienda) y el
 * formulario con los datos de la tienda.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { getCountries } from '@/api/catalogs';
import { applySeller, updateSeller, type MySeller, type SellerInput } from '@/api/store';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage, fieldErrors } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { SelectField, type SelectOption } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import { colors, fonts, spacing, typography } from '@/theme';

/** Los cuatro pasos para vender: pedir la tienda, conectar Stripe, cargar productos, cobrar. */
export function SellIntro() {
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
          <View key={step.icon} style={styles.step}>
            <View style={styles.stepIcon}>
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

type FormProps = {
  /** null = todavía no tiene tienda (se pide); si no, se editan sus datos. */
  seller: MySeller | null;
  onSaved: (seller: MySeller) => void;
  onCancel?: () => void;
};

/** Datos de la tienda. El país y el email arrancan con los del perfil. */
export function SellerForm({ seller, onSaved, onCancel }: FormProps) {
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

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      onSaved(seller ? await updateSeller(form) : await applySeller(form));
    } catch (e) {
      // Los errores de cada campo van debajo del campo; los generales, arriba del botón.
      const fields = fieldErrors(e);
      setErrors({ ...fields, ...(!fields || 'detail' in fields ? { detail: errorMessage(e, t) } : {}) });
    } finally {
      setBusy(false);
    }
  }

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
      <SelectField
        label={t('calendar.country')}
        value={form.country || null}
        options={countries}
        onChange={(v) => set('country')(v ?? '')}
        error={errors.country}
      />
      <TextField label={t('store.city')} value={form.city} onChangeText={set('city')} />
      <TextField
        label={t('store.contactEmail')}
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.email}
      />
      <TextField label={t('store.phone')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <TextField
        label={t('store.website')}
        value={form.website}
        onChangeText={set('website')}
        autoCapitalize="none"
        error={errors.website}
        placeholder="https://"
      />
      {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : null}
      <Button
        title={seller ? t('store.saveShop') : t('store.applyShop')}
        onPress={save}
        loading={busy}
        disabled={!form.name.trim() || !form.country}
      />
      {onCancel ? (
        <Button title={t('store.cancel')} variant="ghost" onPress={onCancel} />
      ) : (
        <Text style={[typography.caption, { textAlign: 'center' }]}>{t('store.applyHint')}</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(47,140,255,0.12)',
  },
});
