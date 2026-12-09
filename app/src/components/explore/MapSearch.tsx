/**
 * Buscador del planeta (arriba del inicio): se escribe un país, una ciudad o el nombre de una regata, marina o
 * profesional, y al tocar un resultado el planeta se centra ahí. Al lado, «Mi ubicación».
 *
 * - Mientras se escribe se filtran al instante los países y los puntos del planeta (sin tildes ni mayúsculas).
 * - Los lugares sueltos («Papudo») se buscan recién al confirmar o al tocar «Buscar … en el mapa»: el buscador de
 *   lugares (OpenStreetMap) no permite pedir una búsqueda por cada letra.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getCountries, type Country } from '@/api/catalogs';
import { searchPlaces, type Place } from '@/api/map';
import { useAuth } from '@/auth/AuthContext';
import { POINT_COLORS } from '@/components/globe/globeHtml';
import type { Planet } from '@/components/globe/PlanetExplorer';
import type { GlobePoint } from '@/components/globe/types';
import { colors, radius, spacing } from '@/theme';
import { locateMe } from '@/utils/myLocation';
import { plain } from '@/utils/text';

const MAX_COUNTRIES = 3;
const MAX_POINTS = 5;
/** Altura de la cámara al ir a un lugar buscado o a mi ubicación: cerca, para ver lo que hay alrededor. */
const PLACE_ZOOM = 0.3;

type Found = { status: 'idle' } | { status: 'loading'; q: string } | { status: 'done'; q: string; places: Place[] } | { status: 'error'; q: string };

export function MapSearch({ planet }: { planet: Planet }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [countries, setCountries] = useState<Country[]>([]);
  const [found, setFound] = useState<Found>({ status: 'idle' });
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    getCountries()
      .then(setCountries)
      .catch(() => {});
  }, []);

  const query = plain(text);
  const matches = useMemo(() => {
    if (query.length < 2) return { countries: [], points: [] };
    const has = (value: string) => plain(value).includes(query);
    return {
      countries: countries.filter((c) => c.latitude && c.longitude && has(c.name)).slice(0, MAX_COUNTRIES),
      points: planet.points.filter((p) => has(p.name) || has(p.subtitle)).slice(0, MAX_POINTS),
    };
  }, [query, countries, planet.points]);

  /** Lugares sueltos (ciudad, pueblo, bahía): se buscan al confirmar. */
  function findPlaces() {
    const q = text.trim();
    if (q.length < 2) return;
    setOpen(true);
    setFound({ status: 'loading', q });
    searchPlaces(q)
      .then((places) => setFound({ status: 'done', q, places }))
      .catch(() => setFound({ status: 'error', q }));
  }

  /** Cierra la lista y deja escrito lo elegido. */
  function done(label: string) {
    setText(label);
    setOpen(false);
    setFound({ status: 'idle' });
  }

  async function myLocation() {
    setLocating(true);
    try {
      const here = await locateMe(user?.country, true);
      planet.goToPlace({ ...here, zoom: PLACE_ZOOM });
    } finally {
      setLocating(false);
    }
  }

  // Lo buscado en lugares corresponde al texto actual (si se sigue escribiendo, se ofrece buscar de nuevo).
  const placesForText = found.status !== 'idle' && found.q === text.trim() ? found : null;
  const showList = open && query.length >= 2;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={text}
            onChangeText={(value) => {
              setText(value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onSubmitEditing={findPlaces}
            placeholder={t('planet.search.placeholder')}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={t('planet.search.label')}
            autoCorrect={false}
            returnKeyType="search"
            style={styles.input}
          />
          {text ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('planet.search.clear')}
              hitSlop={10}
              onPress={() => {
                setText('');
                setFound({ status: 'idle' });
              }}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('planet.search.myLocation')}
          onPress={myLocation}
          style={({ pressed }) => [styles.locate, pressed && { opacity: 0.7 }]}
        >
          {locating ? <ActivityIndicator color={colors.text} size="small" /> : <Ionicons name="locate-outline" size={22} color={colors.text} />}
        </Pressable>
      </View>

      {showList ? (
        <View style={styles.list}>
          {matches.countries.map((c) => (
            <ResultRow
              key={c.iso_code}
              icon="flag-outline"
              title={c.name}
              subtitle={t('planet.search.country')}
              onPress={() => {
                planet.goToPlace({ lat: Number(c.latitude), lng: Number(c.longitude), iso: c.iso_code });
                done(c.name);
              }}
            />
          ))}
          {matches.points.map((p) => (
            <PointRow
              key={p.id}
              point={p}
              onPress={() => {
                planet.goTo(p);
                done(p.name);
              }}
            />
          ))}
          {placesForText?.status === 'done'
            ? placesForText.places.map((place) => (
                <ResultRow
                  key={`${place.lat},${place.lng}`}
                  icon="location-outline"
                  title={place.name}
                  subtitle={place.subtitle}
                  onPress={() => {
                    planet.goToPlace({ lat: place.lat, lng: place.lng, iso: place.country, zoom: PLACE_ZOOM });
                    done(place.name);
                  }}
                />
              ))
            : null}
          {placesForText?.status === 'loading' ? <Text style={styles.note}>{t('planet.search.searching')}</Text> : null}
          {placesForText?.status === 'done' && !placesForText.places.length ? <Text style={styles.note}>{t('planet.search.noPlaces')}</Text> : null}
          {placesForText?.status === 'error' ? <Text style={styles.note}>{t('planet.search.failed')}</Text> : null}
          {!placesForText || placesForText.status === 'error' ? (
            <ResultRow icon="search" title={t('planet.search.findPlace', { q: text.trim() })} onPress={findPlaces} accent />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function PointRow({ point, onPress }: { point: GlobePoint; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
      <View style={[styles.dot, { backgroundColor: point.live ? POINT_COLORS.live : POINT_COLORS[point.kind] }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {point.name}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {point.typeLabel} · {point.subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

function ResultRow({
  icon,
  title,
  subtitle,
  onPress,
  accent = false,
}: {
  icon: 'flag-outline' | 'location-outline' | 'search';
  title: string;
  subtitle?: string;
  onPress: () => void;
  accent?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
      <Ionicons name={icon} size={16} color={accent ? colors.primary : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, accent && { color: colors.primary }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const box = { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface } as const;

const styles = StyleSheet.create({
  // Encima de lo que venga después (la lista de resultados flota sobre el planeta).
  wrap: { zIndex: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  search: { ...box, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: spacing.sm, minWidth: 0 },
  locate: { ...box, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: {
    ...box,
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surfaceRaised,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  pressed: { backgroundColor: colors.surface },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { color: colors.text, fontSize: 14, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: 12 },
  note: { color: colors.textMuted, fontSize: 13, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
