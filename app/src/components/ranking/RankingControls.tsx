/**
 * Controles de la pestaña Ranking: el desplegable compacto (clase, temporada, país) y la fila de pastillas (tipo de
 * barco, división).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme';
import { flagUrl } from '@/utils/countries';

export type DropdownOption = { value: string; label: string; /** Código ISO para mostrar la bandera. */ flag?: string };

/** Desplegable compacto: el valor elegido y, al tocarlo, la lista para cambiarlo (se abre encima del resto). */
export function Dropdown({
  label,
  value,
  options,
  onChange,
  style,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={[{ zIndex: open ? 30 : 10 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? ''}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => [styles.dropButton, (open || pressed) && { borderColor: colors.primary }]}
      >
        {current?.flag ? <Image source={{ uri: flagUrl(current.flag) }} style={styles.flag} /> : null}
        <Text style={styles.dropText} numberOfLines={1}>
          {current?.label ?? ''}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <ScrollView style={styles.dropMenu} accessibilityRole="menu" nestedScrollEnabled>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                onPress={() => {
                  setOpen(false);
                  if (!selected) onChange(option.value);
                }}
                style={({ pressed }) => [styles.dropOption, selected && styles.dropOptionActive, pressed && { opacity: 0.8 }]}
              >
                {option.flag ? <Image source={{ uri: flagUrl(option.flag) }} style={styles.flag} /> : null}
                <Text style={[styles.dropOptionText, selected && { color: '#fff' }]} numberOfLines={1}>
                  {option.label}
                </Text>
                {selected ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Fila de pastillas que se desliza de costado; una sola elegida. */
export function Pills({
  items,
  selected,
  onSelect,
}: {
  items: { key: string; label: string }[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item.key)}
            style={[styles.pill, active && styles.pillActive]}
          >
            <Text style={[styles.pillText, active && { color: '#fff' }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const box = { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface } as const;

const styles = StyleSheet.create({
  dropButton: { ...box, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, paddingHorizontal: spacing.md },
  dropText: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  dropMenu: { ...box, position: 'absolute', top: '100%', left: 0, right: 0, maxHeight: 280, marginTop: 4, padding: 4, elevation: 6 },
  dropOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  dropOptionActive: { backgroundColor: colors.primary },
  dropOptionText: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  flag: { width: 24, height: 16, borderRadius: 2 },
  pills: { gap: spacing.sm },
  pill: { ...box, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 13 },
});
