import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { searchPlaces, type Place } from '@/api/map';
import { getMarinas, type MarinaSummary } from '@/api/marinas';
import { getProfessionalFilterOptions, getProfessionals, type ProfessionalFilterOptions, type ProfessionalSummary } from '@/api/professionals';
import { getWeatherPlaces } from '@/api/weather';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { setPlanetFocus } from '@/components/explore/planetFocus';
import { Screen } from '@/components/Screen';
import { SelectField } from '@/components/SelectField';
import { colors, fonts, radius, spacing, typography } from '@/theme';
import { distanceKm } from '@/utils/geo';
import { locateMe, type Coords } from '@/utils/myLocation';

// Alto del mapa (fracción de la pantalla); «Ver mapa» lo agranda.
const MAP_SMALL = 0.28;
const MAP_BIG = 0.6;
// Bien de cerca (vista satelital): se ven las marinas y los profesionales de la zona.
const MAP_ALTITUDE = 0.22;
const NEARBY_SIZE = 6;

const MORE_LINKS: { key: 'berths' | 'crew' | 'training'; href: Href }[] = [
  { key: 'berths', href: '/marinas' },
  { key: 'crew', href: '/crew' },
  { key: 'training', href: { pathname: '/msailing', params: { section: 'school' } } },
];

type Nearby = ProfessionalSummary & { km: number | null };

/**
 * Servicios náuticos, como la maqueta D de Miguel: «Publicar servicio», el buscador, los filtros de categoría y país,
 * tu ubicación (con «Cambiar ubicación»), el mapa satelital de la zona (el planeta, detrás) y los profesionales más
 * cercanos con «Cotizar».
 */
export default function ServicesScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { height } = useWindowDimensions();
  const [here, setHere] = useState<Coords | null>(null);
  const [placeName, setPlaceName] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [options, setOptions] = useState<ProfessionalFilterOptions | null>(null);
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [mapTop, setMapTop] = useState<number | null>(null);
  const mapRef = useRef<ComponentRef<typeof View>>(null);
  const mapHeight = Math.round(height * (big ? MAP_BIG : MAP_SMALL));

  // Tu zona (sin pedir permiso de ubicación): el mapa se acerca ahí.
  useEffect(() => {
    let active = true;
    locateMe(user?.country, false).then((c) => active && setHere((current) => current ?? c));
    getProfessionalFilterOptions()
      .then((data) => active && setOptions(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.country]);

  // Sin un lugar elegido, el nombre es el de la zona de navegación más cercana.
  useEffect(() => {
    if (!here || placeName) return undefined;
    let active = true;
    getWeatherPlaces()
      .then(({ zones }) => {
        const nearest = zones.reduce<{ name: string; km: number } | null>((best, z) => {
          const km = distanceKm(here, { lat: z.latitude, lng: z.longitude });
          return !best || km < best.km ? { name: z.name, km } : best;
        }, null);
        if (active && nearest && nearest.km < 400) setPlaceName(nearest.name);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [here, placeName]);

  // El planeta (detrás) se centra en el hueco del mapa.
  useEffect(() => {
    if (!here) return;
    const raise = mapTop === null ? 0.2 : Math.max(0, 0.5 - (mapTop + mapHeight / 2) / height);
    setPlanetFocus('/services', { lat: here.lat, lng: here.lng, altitude: MAP_ALTITUDE, raise, field: null });
  }, [here, mapTop, mapHeight, height]);
  useEffect(() => () => setPlanetFocus('/services', null), []);

  const choosePlace = (place: { lat: number; lng: number; name: string }) => {
    setHere({ lat: place.lat, lng: place.lng });
    setPlaceName(place.name);
    setChanging(false);
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>
          {t('services.hubTitle')}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/sections/[key]', params: { key: 'publish-service' } })}
          style={({ pressed }) => [styles.publish, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.publishText} numberOfLines={1}>
            {t('services.publish')}
          </Text>
        </Pressable>
      </View>

      <ServiceSearch here={here} />

      <View style={styles.filters}>
        <SelectField
          compact
          fill
          icon="layers-outline"
          label={t('services.categoriesLabel')}
          value={specialty}
          placeholder={t('services.categoriesLabel')}
          options={(options?.specialties ?? []).map((s) => ({ value: s.slug, label: s.name }))}
          onChange={setSpecialty}
        />
        <SelectField
          compact
          fill
          icon="location-outline"
          label={t('services.countriesLabel')}
          value={country}
          placeholder={t('services.countriesLabel')}
          options={(options?.countries ?? []).map((c) => ({ value: c.value, label: c.label }))}
          onChange={setCountry}
        />
      </View>

      <View style={styles.place}>
        <Ionicons name="location-outline" size={18} color={colors.text} />
        <Text style={styles.placeText} numberOfLines={1}>
          {placeName ?? t('services.yourArea')}
        </Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setChanging(true)}>
          <Text style={styles.link}>{t('services.changeLocation')}</Text>
        </Pressable>
      </View>

      {/* Hueco para ver el mapa: el planeta está detrás, acercado a tu zona. */}
      <View
        ref={mapRef}
        onLayout={() => mapRef.current?.measureInWindow((_x, y) => setMapTop(y))}
        style={[styles.map, { height: mapHeight }]}
        pointerEvents="box-none"
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => setBig((b) => !b)}
          style={({ pressed }) => [styles.mapButton, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name={big ? 'contract-outline' : 'map-outline'} size={16} color={colors.text} />
          <Text style={styles.mapButtonText}>{big ? t('services.smallerMap') : t('services.seeMap')}</Text>
        </Pressable>
      </View>

      <NearbyList here={here} specialty={specialty} country={country} />

      <View style={styles.more}>
        {MORE_LINKS.map(({ key, href }) => (
          <Pressable key={key} accessibilityRole="link" hitSlop={6} onPress={() => router.push(href)}>
            <Text style={styles.link}>{t(`services.categories.${key}`)}</Text>
          </Pressable>
        ))}
      </View>

      <ChangeLocation
        visible={changing}
        onClose={() => setChanging(false)}
        onPick={choosePlace}
        onMyLocation={async () => {
          const c = await locateMe(user?.country, true);
          setHere(c);
          setPlaceName(null);
          setChanging(false);
        }}
      />
    </Screen>
  );
}

/** «Profesionales cercanos»: los más cerca de tu ubicación (con la categoría y el país elegidos) y «Cotizar». */
function NearbyList({ here, specialty, country }: { here: Coords | null; specialty: string | null; country: string | null }) {
  const { t } = useTranslation();
  const key = `${specialty ?? ''}|${country ?? ''}|${here ? `${here.lat.toFixed(2)},${here.lng.toFixed(2)}` : ''}`;
  const [state, setState] = useState<{ key: string; items?: Nearby[]; error?: boolean }>({ key: '' });

  useEffect(() => {
    let active = true;
    getProfessionals({ specialty, country })
      .then((page) => {
        const items = page.results.map((p) => ({
          ...p,
          km: here && p.latitude && p.longitude ? distanceKm(here, { lat: Number(p.latitude), lng: Number(p.longitude) }) : null,
        }));
        items.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
        if (active) setState({ key, items: items.slice(0, NEARBY_SIZE) });
      })
      .catch(() => active && setState({ key, error: true }));
    return () => {
      active = false;
    };
    // La clave resume la ubicación y los filtros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state.key === key;
  const items = current ? state.items : undefined;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{t('services.nearby')}</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push('/professionals')}>
          <Text style={styles.link}>{t('services.seeAll')}</Text>
        </Pressable>
      </View>
      {!current ? <ActivityIndicator color={colors.primary} /> : null}
      {current && state.error ? <Text style={typography.caption}>{t('services.loadError')}</Text> : null}
      {items && items.length === 0 ? <Text style={typography.caption}>{t('services.noNearby')}</Text> : null}
      {items?.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/professionals/[slug]', params: { slug: p.slug } })}
          style={({ pressed }) => [styles.pro, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.proImage}>
            {p.logo ? (
              <Image source={{ uri: p.logo }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <Ionicons name="construct-outline" size={24} color={colors.primary} />
            )}
          </View>
          <View style={styles.proText}>
            <Text style={styles.proTitle} numberOfLines={1}>
              {p.specialties[0]?.name ?? p.name}
            </Text>
            <Text style={typography.caption} numberOfLines={1}>
              {p.name}
            </Text>
            <View style={styles.proPlace}>
              <Ionicons name="location-outline" size={13} color={colors.textMuted} />
              <Text style={[typography.caption, { flexShrink: 1 }]} numberOfLines={1}>
                {[p.city, p.km !== null ? `${Math.round(p.km)} km` : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('services.quote')}: ${p.name}`}
            onPress={() => router.push({ pathname: '/professionals/quote/[slug]', params: { slug: p.slug } })}
            style={({ pressed }) => [styles.quote, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.quoteText}>{t('services.quote')}</Text>
          </Pressable>
        </Pressable>
      ))}
    </View>
  );
}

/** «Cambiar ubicación»: buscar un lugar (ciudad, puerto, marina) o usar la ubicación del dispositivo. */
function ChangeLocation({
  visible,
  onClose,
  onPick,
  onMyLocation,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (place: { lat: number; lng: number; name: string }) => void;
  onMyLocation: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [loading, setLoading] = useState(false);

  // Se busca al confirmar (no mientras se escribe): así lo pide el servicio de mapas.
  const run = () => {
    const q = query.trim();
    if (q.length < 2) return;
    setLoading(true);
    searchPlaces(q)
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop}>
        <View style={styles.modal}>
          <Text style={typography.heading}>{t('services.changeLocation')}</Text>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={run}
              placeholder={t('services.placePlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
              autoFocus
              accessibilityLabel={t('services.placePlaceholder')}
            />
            {loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          </View>
          <Button title={t('services.searchPlace')} variant="secondary" onPress={run} disabled={query.trim().length < 2} />
          {results?.map((place) => (
            <Pressable
              key={`${place.lat},${place.lng}`}
              accessibilityRole="button"
              onPress={() => onPick({ lat: place.lat, lng: place.lng, name: place.name })}
              style={({ pressed }) => [styles.result, pressed && { backgroundColor: colors.surfaceRaised }]}
            >
              <Ionicons name="location-outline" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultName} numberOfLines={1}>
                  {place.name}
                </Text>
                <Text style={typography.caption} numberOfLines={1}>
                  {place.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
          {results && results.length === 0 ? <Text style={typography.caption}>{t('services.noPlaces')}</Text> : null}
          <Button title={t('services.useMyLocation')} variant="ghost" onPress={onMyLocation} />
          <Button title={t('common.cancel')} variant="secondary" onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

type Result =
  | { type: 'marina'; item: MarinaSummary; km: number | null }
  | { type: 'professional'; item: ProfessionalSummary; km: number | null };

/** Buscador de servicios náuticos: marinas y profesionales por nombre, ciudad o servicio, los más cercanos primero. */
function ServiceSearch({ here }: { here: Coords | null }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ q: string; items: Result[] } | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return undefined;
    let active = true;
    // Se espera a que deje de escribir.
    const timer = setTimeout(() => {
      const km = (lat: string | null, lng: string | null) => (here && lat && lng ? distanceKm(here, { lat: Number(lat), lng: Number(lng) }) : null);
      Promise.all([getMarinas({ q }).catch(() => null), getProfessionals({ q }).catch(() => null)]).then(([marinas, pros]) => {
        if (!active) return;
        const items: Result[] = [
          ...(marinas?.results ?? []).map((item) => ({ type: 'marina' as const, item, km: km(item.latitude, item.longitude) })),
          ...(pros?.results ?? []).map((item) => ({ type: 'professional' as const, item, km: km(item.latitude, item.longitude) })),
        ];
        items.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
        setResults({ q, items: items.slice(0, 8) });
      });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, here]);

  const shown = q.length >= 2 && results?.q === q ? results.items : null;
  const searching = q.length >= 2 && results?.q !== q;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('services.search')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t('services.search')}
        />
        {searching ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('services.clearSearch')} onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {shown ? (
        <View style={styles.results}>
          {shown.length ? (
            shown.map((result) => (
              <Pressable
                key={`${result.type}:${result.item.slug}`}
                accessibilityRole="link"
                onPress={() =>
                  result.type === 'marina'
                    ? router.push({ pathname: '/marinas/[slug]', params: { slug: result.item.slug } })
                    : router.push({ pathname: '/professionals/[slug]', params: { slug: result.item.slug } })
                }
                style={({ pressed }) => [styles.result, pressed && { backgroundColor: 'rgba(47,140,255,0.12)' }]}
              >
                <Ionicons name={result.type === 'marina' ? 'boat-outline' : 'construct-outline'} size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {result.item.name}
                  </Text>
                  <Text style={typography.caption} numberOfLines={1}>
                    {[
                      result.type === 'marina' ? t(`services.kindOne.${result.item.kind}`) : result.item.specialties[0]?.name,
                      result.item.city,
                      result.km !== null ? `${Math.round(result.km)} km` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))
          ) : (
            <Text style={[typography.caption, { padding: spacing.md }]}>{t('services.noResults')}</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

// Mismos tamaños que la Tienda y Eventos.
const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 150, color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  publish: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    flexShrink: 0,
  },
  publishText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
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
  results: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  resultName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  filters: { flexDirection: 'row', gap: spacing.sm },
  place: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  placeText: { flex: 1, minWidth: 0, color: colors.text, fontStyle: 'italic', fontSize: 15 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  map: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.55)',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: spacing.sm,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(11,23,48,0.9)',
  },
  mapButtonText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sectionTitle: { flex: 1, ...typography.heading, fontSize: 18 },
  pro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  proImage: {
    width: 64,
    height: 56,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  proText: { flex: 1, minWidth: 0, gap: 1 },
  proTitle: { color: colors.text, fontFamily: fonts.heading, fontSize: 15 },
  proPlace: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  quote: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary },
  quoteText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  more: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(3,7,18,0.72)', justifyContent: 'center', padding: spacing.lg },
  modal: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
