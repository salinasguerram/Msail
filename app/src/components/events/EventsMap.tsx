/**
 * El hueco de arriba de la pestaña Eventos, por donde se ve el planeta (que ocupa toda la pantalla, detrás).
 *
 * - El planeta se acerca al evento elegido; con ‹ › se pasa al anterior o al siguiente de la lista.
 * - + / − acercan o alejan, y la bandera muestra el viento alrededor de la sede.
 * - La manija de abajo agranda el hueco (tirando hacia abajo o tocándola) y lo vuelve a achicar.
 *
 * Al planeta se le habla con `setPlanetFocus`: este componente solo calcula qué mostrar y dónde.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { EventSummary } from '@/api/events';
import { getArea } from '@/api/weather';
import { setPlanetFocus } from '@/components/explore/planetFocus';
import type { FieldCell } from '@/components/globe/types';
import { colors, fonts, radius, spacing } from '@/theme';

/** Altura inicial de la cámara sobre la sede, y cuánto se puede acercar o alejar. */
const MAP_ALTITUDE = 0.45;
const MIN_ALTITUDE = 0.08;
const MAX_ALTITUDE = 2.5;
const ZOOM_STEP = 0.6;
/** Alto del hueco (fracción de la pantalla): chico (con la lista) y grande (tirando hacia abajo). */
const MAP_SMALL = 0.26;
const MAP_BIG = 0.62;
const MAP_MIDDLE = (MAP_SMALL + MAP_BIG) / 2;
/** Alto aproximado de la barra de arriba, para centrar la sede en el hueco. */
const HEADER_ESTIMATE = 60;
/** Píxeles que tiene que moverse el dedo para que cuente como arrastre y no como toque. */
const DRAG_THRESHOLD = 4;

/** Los eventos que se pueden mostrar en el planeta (los que tienen coordenadas). */
export function withPlace(events: EventSummary[]) {
  return events.filter((e) => e.latitude && e.longitude);
}

type Props = {
  /** Eventos con lugar, en el orden de la lista. */
  events: EventSummary[];
  /** El que muestra el planeta ahora. */
  focused: EventSummary | null;
  onFocus: (slug: string) => void;
};

export function EventsMap({ events, focused, onFocus }: Props) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [altitude, setAltitude] = useState(MAP_ALTITUDE);
  const [mapRatio, setMapRatio] = useState(MAP_SMALL);
  // Arrastre de la manija: dónde empezó el dedo y qué alto tenía el hueco.
  const [dragFrom, setDragFrom] = useState<{ y: number; ratio: number; moved: boolean } | null>(null);
  const wind = useEventWind(focused?.slug ?? null);

  const mapHeight = Math.round(height * mapRatio);
  // Cuánto subir la sede para que quede en el medio del hueco y no en el medio de la pantalla.
  const raise = Math.max(0, 0.5 - (HEADER_ESTIMATE + mapHeight / 2) / height);

  const focusLat = focused ? Number(focused.latitude) : null;
  const focusLng = focused ? Number(focused.longitude) : null;
  const field = wind.field;
  useEffect(() => {
    if (focusLat === null || focusLng === null) return;
    setPlanetFocus('/races', { lat: focusLat, lng: focusLng, altitude, raise, field });
  }, [focusLat, focusLng, altitude, raise, field]);
  // Al salir de la pestaña el planeta vuelve a su vista normal.
  useEffect(() => () => setPlanetFocus('/races', null), []);

  const focusIndex = focused ? events.indexOf(focused) : -1;
  const goTo = (step: number) => {
    if (!events.length) return;
    onFocus(events[(focusIndex + step + events.length) % events.length].slug);
  };
  const zoomBy = (factor: number) => setAltitude((a) => Math.min(MAX_ALTITUDE, Math.max(MIN_ALTITUDE, a * factor)));

  return (
    <>
      <View style={[styles.mapArea, { height: mapHeight }]} pointerEvents="box-none">
        <View style={styles.mapTools} pointerEvents="box-none">
          <MapButton icon="add" label={t('calendar.zoomIn')} onPress={() => zoomBy(ZOOM_STEP)} />
          <MapButton icon="remove" label={t('calendar.zoomOut')} onPress={() => zoomBy(1 / ZOOM_STEP)} />
          <MapButton icon="flag-outline" label={t('planet.wind.button')} active={wind.on} onPress={wind.toggle} />
        </View>
        {focused ? (
          <View style={styles.mapPicker}>
            <MapButton icon="chevron-back" label={t('calendar.previousEvent')} onPress={() => goTo(-1)} disabled={events.length < 2} />
            <View style={styles.mapPlace}>
              <Text style={styles.mapPlaceName} numberOfLines={1}>
                {focused.name}
              </Text>
              <Text style={styles.mapPlaceCount}>
                {focusIndex + 1} / {events.length}
              </Text>
            </View>
            <MapButton icon="chevron-forward" label={t('calendar.nextEvent')} onPress={() => goTo(1)} disabled={events.length < 2} />
          </View>
        ) : null}
      </View>
      {/* Manija: tirando hacia abajo se agranda el hueco; hacia arriba, vuelve. */}
      <View
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => setDragFrom({ y: e.nativeEvent.pageY, ratio: mapRatio, moved: false })}
        onResponderMove={(e) => {
          if (!dragFrom) return;
          const dy = e.nativeEvent.pageY - dragFrom.y;
          if (Math.abs(dy) > DRAG_THRESHOLD && !dragFrom.moved) setDragFrom({ ...dragFrom, moved: true });
          setMapRatio(Math.min(MAP_BIG, Math.max(MAP_SMALL, dragFrom.ratio + dy / height)));
        }}
        onResponderRelease={() => {
          // Un toque abre o cierra; al soltar un arrastre se acomoda en el tamaño más cercano.
          if (dragFrom && !dragFrom.moved) setMapRatio(dragFrom.ratio > MAP_MIDDLE ? MAP_SMALL : MAP_BIG);
          else setMapRatio((r) => (r > MAP_MIDDLE ? MAP_BIG : MAP_SMALL));
          setDragFrom(null);
        }}
        onResponderTerminate={() => setDragFrom(null)}
        accessibilityRole="button"
        accessibilityLabel={t(mapRatio > MAP_SMALL ? 'calendar.smallerMap' : 'calendar.biggerMap')}
        style={styles.handleArea}
      >
        <View style={styles.handle} />
        <Ionicons name={mapRatio > MAP_SMALL ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
      </View>
    </>
  );
}

/**
 * El viento alrededor de la sede elegida, para dibujarlo sobre el planeta. Se pide solo con el botón prendido y una vez
 * por evento.
 */
function useEventWind(slug: string | null) {
  const [on, setOn] = useState(false);
  const [wind, setWind] = useState<{ slug: string; step: number; cells: FieldCell[] } | null>(null);

  useEffect(() => {
    if (!on || !slug || wind?.slug === slug) return undefined;
    let active = true;
    getArea(`event:${slug}`)
      .then((area) => {
        if (!active) return;
        // Primera hora del pronóstico: intensidad y dirección en cada punto de la grilla.
        const cells = area.points.map((p) => ({ lat: p.lat, lng: p.lng, value: p.wind[0], direction: p.wind_dir[0] }));
        setWind({ slug, step: area.step ?? 0.5, cells });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [on, slug, wind?.slug]);

  const field = useMemo(
    () => (on && wind && wind.slug === slug ? { kind: 'wind' as const, step: wind.step, cells: wind.cells } : null),
    [on, wind, slug],
  );
  return { on, toggle: () => setOn((v) => !v), field };
}

/** Botón redondo sobre el mapa (zoom, viento, cambiar de evento). */
function MapButton({
  icon,
  label,
  onPress,
  active = false,
  disabled = false,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.mapButton, active && styles.mapButtonOn, (pressed || disabled) && { opacity: disabled ? 0.35 : 0.7 }]}
    >
      <Ionicons name={icon} size={20} color={active ? '#fff' : colors.text} />
    </Pressable>
  );
}

const glass = { borderWidth: 1, borderColor: 'rgba(120,160,230,0.45)', backgroundColor: 'rgba(11,23,48,0.88)' } as const;

const styles = StyleSheet.create({
  mapArea: { justifyContent: 'flex-end' },
  mapTools: { position: 'absolute', top: 0, right: 0, gap: spacing.sm },
  mapPicker: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'center', maxWidth: '100%' },
  mapPlace: { ...glass, flexShrink: 1, alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill },
  mapPlaceName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 13 },
  mapPlaceCount: { color: colors.textMuted, fontSize: 11 },
  mapButton: { ...glass, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  mapButtonOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  handleArea: { alignItems: 'center', paddingVertical: 4, marginBottom: -spacing.sm },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(230,237,247,0.55)' },
});
