import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { pickImage } from '@/api/photos';
import {
  createProduct,
  deleteProduct,
  deleteProductPhoto,
  getMyProduct,
  setProductCover,
  STORE_CATEGORIES,
  updateProduct,
  uploadProductPhoto,
  type MyProduct,
  type StoreCategory,
} from '@/api/store';
import { useBoatClasses } from '@/api/useBoatClasses';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { useDialogs } from '@/components/Dialogs';
import { FormSection, ToggleRow } from '@/components/FormSection';
import { Screen } from '@/components/Screen';
import { SelectField } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import { colors, radius, spacing, typography } from '@/theme';

const MAX_PHOTOS = 8;

export default withAuth(ProductFormScreen);

/** Cargar o editar un producto de mi tienda. Las fotos se agregan después de guardarlo por primera vez. */
function ProductFormScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { confirm, notify } = useDialogs();
  const classes = useBoatClasses();
  const params = useLocalSearchParams<{ id?: string }>();
  const [product, setProduct] = useState<MyProduct | null>(null);
  const [loading, setLoading] = useState(!!params.id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<StoreCategory>('other');
  const [boatClasses, setBoatClasses] = useState<string[]>([]);
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: params.id ? t('store.editProduct') : t('store.newProduct') });
  }, [navigation, params.id, t]);

  useEffect(() => {
    if (!params.id) return;
    getMyProduct(params.id)
      .then((p) => {
        setProduct(p);
        setTitle(p.title);
        setDescription(p.description);
        setCategory(p.category);
        setBoatClasses(p.boat_classes);
        setPrice(p.price);
        setStock(p.stock === null ? '' : String(p.stock));
        setActive(p.is_active);
      })
      .catch((e) => notify(errorMessage(e, t), 'error'))
      .finally(() => setLoading(false));
  }, [params.id, notify, t]);

  const save = async () => {
    setBusy(true);
    setErrors({});
    const body = {
      title: title.trim(),
      description: description.trim(),
      category,
      boat_classes: boatClasses,
      price: price.replace(',', '.'),
      stock: stock.trim() === '' ? null : Number(stock),
      is_active: active,
    };
    try {
      const saved = product ? await updateProduct(product.id, body) : await createProduct(body);
      setProduct(saved);
      notify(product ? t('store.saved') : t('store.createdAddPhotos'), 'success');
      if (product) router.back();
    } catch (e) {
      const data = (e as { data?: Record<string, string[]> }).data;
      if (data && typeof data === 'object') {
        setErrors(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)])));
      } else {
        notify(errorMessage(e, t), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const addPhoto = async () => {
    if (!product) return;
    const asset = await pickImage();
    if (!asset) return;
    setUploading(true);
    try {
      const photo = await uploadProductPhoto(product.id, asset);
      setProduct((p) => (p ? { ...p, photos: [...p.photos, photo] } : p));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setUploading(false);
    }
  };

  const photoMenu = async (photoId: number, index: number) => {
    if (!product) return;
    const choice = await confirm({
      title: t('store.photo'),
      message: index === 0 ? undefined : t('store.makeCoverHint'),
      confirmLabel: index === 0 ? t('store.delete') : t('store.makeCover'),
      destructive: index === 0,
    });
    if (!choice) return;
    try {
      if (index === 0) {
        await deleteProductPhoto(product.id, photoId);
        setProduct({ ...product, photos: product.photos.filter((p) => p.id !== photoId) });
      } else {
        await setProductCover(product.id, photoId);
        const moved = product.photos.find((p) => p.id === photoId)!;
        setProduct({ ...product, photos: [moved, ...product.photos.filter((p) => p.id !== photoId)] });
      }
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  };

  const remove = async () => {
    if (!product) return;
    if (!(await confirm({ title: t('store.deleteProduct'), message: product.title, confirmLabel: t('store.delete'), destructive: true }))) return;
    try {
      await deleteProduct(product.id);
      router.back();
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  };

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      </Screen>
    );
  }

  const classOptions = classes.filter((c) => !boatClasses.includes(c.slug)).map((c) => ({ value: c.slug, label: c.name }));

  return (
    <Screen>
      {product?.is_hidden ? (
        <Card style={{ borderColor: colors.danger, gap: spacing.xs }}>
          <Text style={[typography.body, { fontWeight: '700', color: colors.danger }]}>{t('store.hiddenByMsail')}</Text>
          {product.hidden_reason ? <Text style={typography.caption}>{product.hidden_reason}</Text> : null}
        </Card>
      ) : null}

      {product ? (
        <FormSection label={t('store.photos')}>
          <View style={styles.photos}>
            {product.photos.map((photo, index) => (
              <Pressable
                key={photo.id}
                accessibilityRole="button"
                accessibilityLabel={t('store.photoN', { n: index + 1 })}
                onPress={() => photoMenu(photo.id, index)}
                style={styles.photo}
              >
                <Image source={{ uri: photo.image }} style={StyleSheet.absoluteFill} />
                {index === 0 ? (
                  <View style={styles.cover}>
                    <Text style={styles.coverText}>{t('store.cover')}</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
            {product.photos.length < MAX_PHOTOS ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('store.addPhoto')} onPress={addPhoto} style={[styles.photo, styles.addPhoto]}>
                {uploading ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="camera-outline" size={26} color={colors.primary} />}
              </Pressable>
            ) : null}
          </View>
        </FormSection>
      ) : (
        <Text style={typography.caption}>{t('store.photosAfterSave')}</Text>
      )}

      <TextField label={t('store.productName')} value={title} onChangeText={setTitle} error={errors.title} />
      <TextField
        label={t('store.productDescription')}
        value={description}
        onChangeText={setDescription}
        multiline
        style={{ minHeight: 110, paddingTop: spacing.md, textAlignVertical: 'top' }}
        error={errors.description}
      />

      <FormSection label={t('store.category')}>
        <ChipGroup>
          {STORE_CATEGORIES.map((key) => (
            <Chip key={key} label={t(`store.categories.${key}`)} selected={category === key} onPress={() => setCategory(key)} />
          ))}
        </ChipGroup>
      </FormSection>

      <FormSection label={t('store.forClasses')}>
        <Text style={typography.caption}>{t('store.forClassesHint')}</Text>
        {boatClasses.length ? (
          <ChipGroup>
            {boatClasses.map((slug) => (
              <Chip
                key={slug}
                label={`${classes.find((c) => c.slug === slug)?.name ?? slug}  ✕`}
                selected
                onPress={() => setBoatClasses((list) => list.filter((s) => s !== slug))}
              />
            ))}
          </ChipGroup>
        ) : null}
        <SelectField
          label={t('store.addClass')}
          value={null}
          placeholder={t('store.anyBoat')}
          options={classOptions}
          onChange={(v) => v && setBoatClasses((list) => [...list, v])}
        />
      </FormSection>

      <View style={styles.twoColumns}>
        <View style={{ flex: 1 }}>
          <TextField label={t('store.priceUsd')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" error={errors.price} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label={t('store.stock')}
            value={stock}
            onChangeText={(v) => setStock(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder={t('store.noLimit')}
            error={errors.stock}
          />
        </View>
      </View>

      <ToggleRow label={t('store.publishedToggle')} hint={t('store.publishedHint')} value={active} onChange={setActive} />

      {errors.detail ? <Text style={{ color: colors.danger }}>{errors.detail}</Text> : null}
      <Button title={product ? t('store.save') : t('store.createProduct')} onPress={save} loading={busy} disabled={!title.trim() || !price} />
      {product ? <Button title={t('store.deleteProduct')} variant="ghost" onPress={remove} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: { width: 92, height: 92, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  addPhoto: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary },
  cover: { position: 'absolute', left: 4, bottom: 4, backgroundColor: 'rgba(5,11,24,0.8)', borderRadius: radius.sm, paddingHorizontal: 6 },
  coverText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  twoColumns: { flexDirection: 'row', gap: spacing.md },
});
