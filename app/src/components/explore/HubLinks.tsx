/**
 * Fila de solo texto debajo del logo del inicio: Navegación · Sailor Chat · Ofertas. Cada una abre su página
 * (app/sections/[key]). Se ven para todos; si una es de pago, su página muestra qué incluye Premium.
 */

import { router } from 'expo-router';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HOME_HUBS } from '@/components/sections/hubs';
import { colors, fonts, spacing } from '@/theme';

export function HubLinks() {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      {HOME_HUBS.map((hub, index) => (
        <Fragment key={hub.key}>
          {index ? <View style={styles.divider} /> : null}
          <Pressable
            accessibilityRole="link"
            onPress={() => (hub.href ? router.push(hub.href) : router.push({ pathname: '/sections/[key]', params: { key: hub.key } }))}
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.text} numberOfLines={1}>
              {t(hub.title)}
            </Text>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  link: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, minWidth: 0 },
  text: { color: colors.text, fontFamily: fonts.heading, fontSize: 15 },
  divider: { width: 1, height: 20, backgroundColor: colors.border },
});
