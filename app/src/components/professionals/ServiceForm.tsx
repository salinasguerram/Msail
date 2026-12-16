/**
 * Publicar servicio: la explicación de cómo funciona (para quien todavía no publicó) y el formulario de la ficha.
 * La ficha queda por aprobar hasta que la revisa el equipo; al guardar, el servidor la ubica en el planeta con la
 * dirección o la ciudad.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { getCountries } from '@/api/catalogs';
import {
  getProfessionalFilterOptions,
  publishProfessional,
  updateMyProfessional,
  type MyProfessional,
  type MyProfessionalInput,
  type Specialty,
} from '@/api/professionals';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage, fieldErrors } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { FormSection } from '@/components/FormSection';
import { SelectField, type SelectOption } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import { colors, fonts, spacing, typography } from '@/theme';

const MAX_SPECIALTIES = 5;

/** Los tres pasos: la ficha, los pedidos de presupuesto y el mapa. */
export function PublishIntro() {
  const { t } = useTranslation();
  const steps = [
    { icon: 'id-card-outline' as const, text: t('myService.intro.profile') },
    { icon: 'checkmark-done-outline' as const, text: t('myService.intro.review') },
    { icon: 'map-outline' as const, text: t('myService.intro.map') },
    { icon: 'chatbox-ellipses-outline' as const, text: t('myService.intro.quotes') },
  ];
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={styles.title}>{t('myService.publishTitle')}</Text>
      <Text style={[typography.body, { color: colors.textMuted }]}>{t('myService.publishText')}</Text>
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
        <Text style={[typography.caption, { color: colors.success, fontWeight: '700' }]}>{t('myService.free')}</Text>
      </Card>
    </View>
  );
}

type FormProps = {
  /** null = todavía no publicó (se crea); si no, se editan sus datos. */
  professional: MyProfessional | null;
  onSaved: (professional: MyProfessional) => void;
  onCancel?: () => void;
};

export function ServiceForm({ professional, onSaved, onCancel }: FormProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [countries, setCountries] = useState<SelectOption[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [form, setForm] = useState<MyProfessionalInput>({
    name: professional?.name ?? '',
    headline: professional?.headline ?? '',
    description: professional?.description ?? '',
    specialties: professional?.specialties ?? [],
    country: professional?.country ?? user?.country ?? '',
    city: professional?.city ?? '',
    address: professional?.address ?? '',
    service_area: professional?.service_area ?? '',
    whatsapp: professional?.whatsapp ?? '',
    email: professional?.email ?? user?.email ?? '',
    phone: professional?.phone ?? '',
    website: professional?.website ?? '',
    instagram: professional?.instagram ?? '',
    languages: professional?.languages ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCountries()
      .then((list) => setCountries(list.map((c) => ({ value: c.iso_code, label: c.name }))))
      .catch(() => {});
    getProfessionalFilterOptions()
      .then((options) => setSpecialties(options.specialties))
      .catch(() => {});
  }, []);

  const set = (key: Exclude<keyof MyProfessionalInput, 'specialties'>) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  function toggleSpecialty(slug: string) {
    setForm((f) => {
      if (f.specialties.includes(slug)) return { ...f, specialties: f.specialties.filter((s) => s !== slug) };
      if (f.specialties.length >= MAX_SPECIALTIES) return f;
      return { ...f, specialties: [...f.specialties, slug] };
    });
  }

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      onSaved(professional ? await updateMyProfessional(form) : await publishProfessional(form));
    } catch (e) {
      // Los errores de cada campo van debajo del campo; los generales, arriba del botón.
      const fields = fieldErrors(e);
      setErrors({ ...fields, ...(!fields || 'detail' in fields ? { detail: errorMessage(e, t) } : {}) });
    } finally {
      setBusy(false);
    }
  }

  const ready = form.name.trim() && form.country && form.city.trim() && form.specialties.length > 0;

  return (
    <Card style={{ gap: spacing.md }}>
      <TextField label={t('myService.name')} value={form.name} onChangeText={set('name')} error={errors.name} placeholder={t('myService.namePlaceholder')} />
      <TextField
        label={t('myService.headline')}
        value={form.headline}
        onChangeText={set('headline')}
        error={errors.headline}
        placeholder={t('myService.headlinePlaceholder')}
        maxLength={160}
      />

      <FormSection label={t('myService.specialties', { max: MAX_SPECIALTIES })} error={errors.specialties}>
        <ChipGroup>
          {specialties.map((s) => (
            <Chip key={s.slug} label={s.name} selected={form.specialties.includes(s.slug)} onPress={() => toggleSpecialty(s.slug)} />
          ))}
        </ChipGroup>
      </FormSection>

      <TextField
        label={t('myService.description')}
        value={form.description}
        onChangeText={set('description')}
        placeholder={t('myService.descriptionPlaceholder')}
        multiline
        style={{ minHeight: 110, paddingTop: spacing.md, textAlignVertical: 'top' }}
      />

      <Text style={styles.section}>{t('myService.whereTitle')}</Text>
      <SelectField
        label={t('calendar.country')}
        value={form.country || null}
        options={countries}
        onChange={(v) => set('country')(v ?? '')}
        error={errors.country}
      />
      <TextField label={t('myService.city')} value={form.city} onChangeText={set('city')} error={errors.city} />
      <TextField
        label={t('myService.address')}
        value={form.address}
        onChangeText={set('address')}
        placeholder={t('myService.addressPlaceholder')}
      />
      <TextField
        label={t('myService.serviceArea')}
        value={form.service_area}
        onChangeText={set('service_area')}
        placeholder={t('myService.serviceAreaPlaceholder')}
      />

      <Text style={styles.section}>{t('myService.contactTitle')}</Text>
      <Text style={typography.caption}>{t('myService.contactHint')}</Text>
      <TextField
        label={t('myService.email')}
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.email}
      />
      <TextField label={t('myService.whatsapp')} value={form.whatsapp} onChangeText={set('whatsapp')} keyboardType="phone-pad" placeholder="+34 600 000 000" error={errors.whatsapp} />
      <TextField label={t('myService.phone')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" error={errors.phone} />
      <TextField
        label={t('myService.website')}
        value={form.website}
        onChangeText={set('website')}
        autoCapitalize="none"
        placeholder="https://"
        error={errors.website}
      />
      <TextField label="Instagram" value={form.instagram} onChangeText={set('instagram')} autoCapitalize="none" placeholder="@" error={errors.instagram} />
      <TextField
        label={t('myService.languages')}
        value={form.languages}
        onChangeText={set('languages')}
        placeholder={t('myService.languagesPlaceholder')}
      />

      {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : null}
      <Button
        title={professional ? t('myService.save') : t('myService.publish')}
        onPress={save}
        loading={busy}
        disabled={!ready}
      />
      {onCancel ? (
        <Button title={t('store.cancel')} variant="ghost" onPress={onCancel} />
      ) : (
        <Text style={[typography.caption, { textAlign: 'center' }]}>{t('myService.publishHint')}</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  section: { color: colors.text, fontWeight: '700', fontSize: 15, marginTop: spacing.sm },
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
