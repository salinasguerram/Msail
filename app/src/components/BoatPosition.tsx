import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getBoatPosition, type Boat, type BoatPosition as Position } from '@/api/boats';
import { Card } from '@/components/Card';
import { SeaMap } from '@/components/seamap/SeaMap';
import { colors, radius, spacing, typography } from '@/theme';

/** «hace 5 min», «hace 3 h», «hace 2 días». */
function ago(iso: string, language: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 48 * 60) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / 1440), 'day');
}

/**
 * Posición AIS del barco (con su MMSI): la última que mandó el equipo AIS, en la carta náutica.
 * Si MSAIL todavía no tiene el servicio de AIS activado, los links públicos de MarineTraffic y VesselFinder.
 */
export function BoatPositionCard({ boat }: { boat: Boat }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<Position | null>(null);

  useEffect(() => {
    let active = true;
    getBoatPosition(boat.id)
      .then((result) => active && setData(result))
      .catch(() => active && setData(null));
    return () => {
      active = false;
    };
  }, [boat.id, boat.mmsi]);

  // El dueño sin MMSI: una invitación a cargarlo.
  if (boat.is_owner && !boat.mmsi) {
    return (
      <Card style={{ gap: spacing.sm }}>
        <Text style={typography.label}>{t('boats.aisTitle')}</Text>
        <Text style={typography.caption}>{t('boats.aisInvite')}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/boats/edit', params: { id: String(boat.id) } })}>
          <Text style={styles.link}>{t('boats.aisAdd')}</Text>
        </Pressable>
      </Card>
    );
  }
  if (!data?.mmsi) return null;

  const position = data.position;
  const details = position
    ? [
        position.received ? t('boats.aisLast', { when: ago(position.received, i18n.language) }) : null,
        position.speed !== null ? `${position.speed.toLocaleString(i18n.language, { maximumFractionDigits: 1 })} kn` : null,
        position.course !== null ? t('boats.aisCourse', { deg: Math.round(position.course) }) : null,
      ].filter(Boolean)
    : [];

  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={typography.label}>{t('boats.aisTitle')}</Text>
      {position ? (
        <>
          <SeaMap
            center={{ lat: position.lat, lng: position.lng }}
            zoom={11}
            mode="fleet"
            wind={null}
            boats={[{ id: boat.id, name: boat.name, color: colors.primary, track: [], pos: [position.lat, position.lng], cog: position.course, speed: position.speed }]}
            focusBoat={boat.id}
            style={styles.map}
            accessibilityLabel={t('boats.aisMapLabel', { name: boat.name })}
          />
          <Text style={typography.body}>{details.join(' · ')}</Text>
        </>
      ) : (
        <Text style={typography.caption}>{data.enabled ? t('boats.aisNoPosition') : t('boats.aisSoon')}</Text>
      )}
      <Text style={typography.caption}>MMSI {data.mmsi}</Text>
      {data.links ? (
        <View style={styles.links}>
          <LinkChip label="MarineTraffic" url={data.links.marinetraffic} />
          <LinkChip label="VesselFinder" url={data.links.vesselfinder} />
        </View>
      ) : null}
    </Card>
  );
}

function LinkChip({ label, url }: { label: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)} style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}>
      <Ionicons name="open-outline" size={14} color={colors.primary} />
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  map: { height: 220, borderRadius: radius.md, overflow: 'hidden' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  link: { color: colors.primary, fontWeight: '600' },
});
