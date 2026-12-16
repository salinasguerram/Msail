/**
 * Publicar o editar un aviso de Ofertas (?id= para editar). Al publicarlo queda por aprobar y se abre su pantalla,
 * donde se suben las fotos.
 */

import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { getCountries } from '@/api/catalogs';
import { createOffer, CURRENCIES, getMyOffer, OFFER_KINDS, updateOffer, type MyOffer, type OfferInput, type OfferKind } from '@/api/offers';
import { useBoatClasses } from '@/api/useBoatClasses';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage, fieldErrors } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { FormSection } from '@/components/FormSection';
import { Screen } from '@/components/Screen';
import { SelectField, type SelectOption } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import { colors, spacing, typography } from '@/theme';
import { fromIsoDate, isDate, toIsoDate, typeDate } from '@/utils/dateInput';

export default withAuth(OfferFormScreen);

type Form = Omit<OfferInput, 'price' | 'date' | 'kind'> & { kind: OfferKind | null; price: string; date: string };

function toForm(offer: MyOffer | null, country: string): Form {
  return {
    kind: offer?.kind ?? null,
    title: offer?.title ?? '',
    description: offer?.description ?? '',
    country: offer?.country ?? country,
    city: offer?.city ?? '',
    boat_class: offer?.boat_class ?? null,
    price: offer?.price ? String(Number(offer.price)) : '',
    currency: offer?.currency ?? 'USD',
    date: fromIsoDate(offer?.date),
  };
}

function OfferFormScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const classes = useBoatClasses();
  const [countries, setCountries] = useState<SelectOption[]>([]);
  const [offer, setOffer] = useState<MyOffer | null>(null);
  const [form, setForm] = useState<Form | null>(id ? null : { ...toForm(null, user?.country ?? ''), kind: OFFER_KINDS.includes(kind as OfferKind) ? (kind as OfferKind) : null });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: id ? t('offers.editTitle') : t('offers.publish') });
  }, [navigation, id, t]);

  useEffect(() => {
    getCountries()
      .then((list) => setCountries(list.map((c) => ({ value: c.iso_code, label: c.name }))))
      .catch(() => {});
    if (id) {
      getMyOffer(id)
        .then((data) => {
          setOffer(data);
          setForm(toForm(data, ''));
        })
        .catch((e) => setErrors({ detail: errorMessage(e, t) }));
    }
  }, [id, t]);

  if (!form) {
    return (
      <Screen>
        {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />}
      </Screen>
    );
  }

  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const badDate = form.date !== '' && !isDate(form.date);
  const ready = form.kind && form.title.trim().length >= 5 && form.description.trim().length >= 20 && form.country && form.city.trim() && !badDate;

  async function save() {
    if (!form?.kind) return;
    setBusy(true);
    setErrors({});
    const body: OfferInput = {
      ...form,
      kind: form.kind,
      price: form.price.trim() === '' ? null : form.price.replace(',', '.').trim(),
      date: form.date ? toIsoDate(form.date) : null,
    };
    try {
      if (offer) {
        await updateOffer(offer.id, body);
        router.back();
      } else {
        const created = await createOffer(body);
        // A su pantalla, para subir las fotos.
        router.replace({ pathname: '/offers/mine/[id]', params: { id: String(created.id) } });
      }
    } catch (e) {
      const fields = fieldErrors(e);
      setErrors({ ...fields, ...(!fields || 'detail' in fields ? { detail: errorMessage(e, t) } : {}) });
    } finally {
      setBusy(false);
    }
  }

  const classOptions = classes.map((c) => ({ value: c.slug, label: c.name }));
  const showClass = form.kind === 'boat' || form.kind === 'job' || form.kind === 'outing';

  return (
    <Screen>
      {!offer ? <Text style={[typography.body, { color: colors.textMuted }]}>{t('offers.formIntro')}</Text> : null}
      <Card style={{ gap: spacing.md }}>
        <FormSection label={t('offers.kindLabel')} error={errors.kind}>
          <ChipGroup>
            {OFFER_KINDS.map((k) => (
              <Chip key={k} label={t(`offers.kinds.${k}`)} selected={form.kind === k} onPress={() => set('kind')(k)} />
            ))}
          </ChipGroup>
        </FormSection>

        <TextField
          label={t('offers.titleLabel')}
          value={form.title}
          onChangeText={set('title')}
          placeholder={form.kind ? t(`offers.titlePlaceholder.${form.kind}`) : ''}
          maxLength={120}
          error={errors.title}
        />
        <TextField
          label={t('offers.description')}
          value={form.description}
          onChangeText={set('description')}
          placeholder={form.kind ? t(`offers.descriptionPlaceholder.${form.kind}`) : ''}
          multiline
          maxLength={4000}
          error={errors.description}
          style={{ minHeight: 130, paddingTop: spacing.md, textAlignVertical: 'top' }}
        />

        {showClass ? (
          <SelectField
            label={t('offers.boatClass')}
            value={form.boat_class}
            placeholder={t('offers.anyClass')}
            options={classOptions}
            onChange={set('boat_class')}
          />
        ) : null}

        <SelectField label={t('calendar.country')} value={form.country || null} options={countries} onChange={(v) => set('country')(v ?? '')} error={errors.country} />
        <TextField label={t('offers.city')} value={form.city} onChangeText={set('city')} error={errors.city} />

        <View style={styles.row}>
          <View style={{ flex: 2 }}>
            <TextField
              label={t(form.kind === 'boat' ? 'offers.priceBoat' : 'offers.price')}
              value={form.price}
              onChangeText={(v) => set('price')(v.replace(/[^\d.,]/g, ''))}
              keyboardType="decimal-pad"
              placeholder={form.kind === 'boat' ? '' : t('offers.pricePlaceholder')}
              error={errors.price}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SelectField label={t('offers.currency')} value={form.currency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} onChange={(v) => set('currency')(v ?? 'USD')} />
          </View>
        </View>
        {form.kind !== 'boat' ? <Text style={typography.caption}>{t('offers.priceHint')}</Text> : null}

        {form.kind && form.kind !== 'boat' ? (
          <TextField
            label={t(`offers.dateInput.${form.kind}`)}
            value={form.date}
            onChangeText={(v) => set('date')(typeDate(v))}
            placeholder={t('result.datePlaceholder')}
            keyboardType="numbers-and-punctuation"
            error={badDate ? t('result.invalidDate') : errors.date}
          />
        ) : null}

        {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : null}
        <Button title={offer ? t('offers.save') : t('offers.submit')} onPress={save} loading={busy} disabled={!ready} />
        {!offer ? <Text style={[typography.caption, { textAlign: 'center' }]}>{t('offers.submitHint')}</Text> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
});
