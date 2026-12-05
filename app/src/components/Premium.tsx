import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurTargetView, BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { getPremium } from '@/api/premium';
import { useAuth } from '@/auth/AuthContext';

import { Button } from '@/components/Button';
import { useScreenBottom } from '@/components/Screen';
import { colors, fonts, radius, spacing, typography } from '@/theme';

/** Dorado de MSAIL Premium (el mismo tono de los avisos, para que combine con el azul noche). */
export const PREMIUM = colors.warning;
export const PREMIUM_SOFT = 'rgba(245,185,66,0.12)';

/** Etiqueta "PREMIUM": con candado si el usuario todavía no tiene acceso. */
export function PremiumBadge({ locked = false, style }: { locked?: boolean; style?: ViewStyle }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.badge, style]}>
      <Ionicons name={locked ? 'lock-closed' : 'star'} size={10} color={PREMIUM} />
      <Text style={styles.badgeText}>{t('premium.badge')}</Text>
    </View>
  );
}

/**
 * Contenido exclusivo que el usuario no puede ver: el contenido se ve desenfocado y encima la invitación a hacerse
 * Premium, que lleva a la pantalla de pago. El servidor no manda el texto real: lo desenfocado es un relleno.
 */
export function PremiumLock({ preview }: { preview: string }) {
  const { t } = useTranslation();
  const target = useRef<ComponentRef<typeof View>>(null);
  const filler = [preview, t('premium.lockFiller'), preview, t('premium.lockFiller')];
  return (
    <View style={styles.lockArea}>
      <BlurTargetView ref={target} style={styles.lockContent}>
        {filler.map((paragraph, i) => (
          <Text key={i} style={typography.body}>
            {paragraph}
          </Text>
        ))}
      </BlurTargetView>
      <BlurView
        intensity={45}
        tint="dark"
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        style={styles.lockBlur}
      />
      <View style={styles.lockOverlay}>
        <View style={styles.lockIcon}>
          <Ionicons name="lock-closed" size={22} color={PREMIUM} />
        </View>
        <Text style={styles.lockTitle}>{t('premium.lockTitle')}</Text>
        <Text style={[typography.caption, { textAlign: 'center', color: colors.text }]}>{t('premium.lockText')}</Text>
        <View style={{ alignSelf: 'stretch' }}>
          <Button title={t('premium.cta')} onPress={() => router.push('/premium')} />
        </View>
      </View>
    </View>
  );
}

/** Si la app bloquea las secciones Premium (se apaga desde el servidor con PREMIUM_GATE). Se pide una sola vez. */
let gateCache: boolean | null = null;
let gateRequest: Promise<boolean> | null = null;

/**
 * true si este usuario ve las secciones Premium bloqueadas: no tiene Premium y el bloqueo está prendido.
 * Gratis para todos: el inicio, noticias, clima y el perfil.
 */
export function usePremiumLocked() {
  const { user } = useAuth();
  const [gate, setGate] = useState(gateCache ?? true);
  useEffect(() => {
    if (gateCache !== null) return;
    let active = true;
    gateRequest ??= getPremium()
      .then((info) => info.gate !== false)
      .catch(() => true);
    gateRequest.then((value) => {
      gateCache = value;
      if (active) setGate(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return gate && !user?.is_premium;
}

const GATE_MIN_HEIGHT = 280;

/**
 * Sección entera solo para Premium (boceto aprobado): lo de abajo se ve difuminado de lado a lado hasta la barra
 * de pestañas, sin que se lea nada, y encima el recuadro dorado con la invitación. Sin bloqueo muestra el contenido tal cual.
 */
export function PremiumGate({ locked, title, text, children }: { locked: boolean; title: string; text: string; children: ReactNode }) {
  const { t } = useTranslation();
  const target = useRef<ComponentRef<typeof View>>(null);
  const area = useRef<ComponentRef<typeof View>>(null);
  const getBottom = useScreenBottom();
  const [height, setHeight] = useState(GATE_MIN_HEIGHT);

  // Alto: desde donde empieza el bloqueo hasta el final de lo visible (la barra de pestañas).
  const fit = useCallback(() => {
    area.current?.measureInWindow((_x, y) => {
      getBottom().then((bottom) => {
        if (bottom) setHeight(Math.max(GATE_MIN_HEIGHT, Math.round(bottom - y)));
      });
    });
  }, [getBottom]);
  // Lo de arriba puede terminar de cargar después (y en la web onLayout no avisa si solo se corre): se mide de nuevo.
  useEffect(() => {
    if (!locked) return undefined;
    const timers = [300, 1000, 2500].map((ms) => setTimeout(fit, ms));
    return () => timers.forEach(clearTimeout);
  }, [locked, fit]);

  if (!locked) return <>{children}</>;
  return (
    <View ref={area} onLayout={fit} collapsable={false} style={[styles.gate, { height }]}>
      <BlurTargetView ref={target} style={styles.gateContent} pointerEvents="none" aria-hidden>
        {children}
      </BlurTargetView>
      <BlurView intensity={28} tint="dark" blurMethod="dimezisBlurViewSdk31Plus" blurTarget={target} style={styles.gateBlur} />
      <View style={styles.gateBox}>
        <View style={styles.lockIcon}>
          <Ionicons name="lock-closed" size={22} color={PREMIUM} />
        </View>
        <Text style={styles.lockTitle}>{title}</Text>
        <Text style={[typography.caption, { textAlign: 'center', color: colors.text }]}>{text}</Text>
        <View style={{ alignSelf: 'stretch' }}>
          <Button title={t('premium.cta')} onPress={() => router.push('/premium')} />
        </View>
      </View>
    </View>
  );
}

/** Botón de una acción solo para Premium (comprar, vender, pedir amarre…): con candado, lleva a hacerse Premium. */
export function PremiumButton({ title }: { title: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/premium')}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name="lock-closed" size={16} color="#fff" />
      <Text style={styles.actionText}>{title}</Text>
    </Pressable>
  );
}

/** Fila del contacto (marinas y profesionales) sin Premium: en vez de teléfono, email y web, la invitación. */
export function PremiumContactRow() {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/premium')}
      style={({ pressed }) => [styles.contactRow, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="lock-closed" size={18} color={PREMIUM} />
      <Text style={[typography.body, { flex: 1, color: PREMIUM }]}>{t('premium.gate.contact')}</Text>
      <Ionicons name="chevron-forward" size={16} color={PREMIUM} />
    </Pressable>
  );
}

/** Acceso a Premium (en el perfil y en Videos): el estado de la membresía o la invitación a sumarse. */
export function PremiumEntry({ active, text }: { active: boolean; text: string }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/premium')}
      style={({ pressed }) => [styles.entry, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.entryIcon}>
        <Ionicons name={active ? 'star' : 'star-outline'} size={20} color={PREMIUM} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.entryTitle}>{active ? t('premium.youArePremium') : t('premium.title')}</Text>
        <Text style={typography.caption}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: PREMIUM,
    backgroundColor: PREMIUM_SOFT,
  },
  badgeText: { color: PREMIUM, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  lockArea: {
    minHeight: 320,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: PREMIUM,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  lockContent: { gap: spacing.md, padding: spacing.lg },
  lockBlur: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  lockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  lockIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PREMIUM_SOFT,
  },
  lockTitle: { color: colors.text, fontFamily: fonts.heading, fontSize: 18, textAlign: 'center' },
  // De lado a lado (sin el margen de la pantalla) y sin dejar ver lo de abajo.
  gate: { marginHorizontal: -spacing.lg, marginBottom: -spacing.lg, overflow: 'hidden' },
  gateContent: { gap: spacing.lg, paddingHorizontal: spacing.lg },
  gateBlur: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9,18,38,0.55)' },
  gateBox: {
    position: 'absolute',
    top: spacing.md,
    bottom: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: PREMIUM,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  actionText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: PREMIUM,
    backgroundColor: colors.surface,
  },
  entryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PREMIUM_SOFT,
  },
  entryTitle: { color: colors.text, fontFamily: fonts.heading, fontSize: 15 },
});
