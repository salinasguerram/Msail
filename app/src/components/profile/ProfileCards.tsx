/**
 * Tarjetas de la pestaña Perfil: la invitación a crear cuenta, el aviso de email sin verificar, el acceso al panel,
 * los números (regatas, podios, victorias), los datos de navegante, mis barcos y mis resultados, el idioma y los
 * enlaces legales y de la cuenta.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { BoatSummary } from '@/api/boats';
import { ADMIN_URL } from '@/api/client';
import type { RaceResult, SailorProfile } from '@/api/profiles';
import { className, useBoatClasses } from '@/api/useBoatClasses';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip, ChipGroup } from '@/components/Chip';
import { LanguagePicker } from '@/components/LanguagePicker';
import { colors, radius, spacing, typography } from '@/theme';

/** Sin sesión: invitación a crear cuenta o entrar. */
export function GuestCard() {
  const { t } = useTranslation();
  return (
    <Card style={styles.guest}>
      <View style={styles.guestAvatar}>
        <Ionicons name="person" size={36} color={colors.primary} />
      </View>
      <Text style={[typography.heading, styles.center]}>{t('profile.guestTitle')}</Text>
      <Text style={[typography.caption, styles.center]}>{t('profile.guestText')}</Text>
      <View style={styles.actions}>
        <Button title={t('profile.register')} onPress={() => router.push('/register')} />
        <Button title={t('profile.login')} variant="secondary" onPress={() => router.push('/login')} />
      </View>
    </Card>
  );
}

/** Aviso amarillo para verificar el email (sin verificar no se puede comprar, vender ni contactar). */
export function VerifyEmailBanner() {
  const { t } = useTranslation();
  return (
    <Pressable style={styles.banner} onPress={() => router.push('/verify-email')} accessibilityRole="button">
      <Ionicons name="mail-unread-outline" size={20} color={colors.warning} />
      <Text style={styles.bannerText}>{t('profile.verifyBanner')}</Text>
      <Text style={styles.bannerAction}>{t('profile.verifyAction')}</Text>
    </Pressable>
  );
}

/** Solo para el equipo de MSAIL: abre el panel de administración. */
export function AdminLink() {
  const { t } = useTranslation();
  return (
    <Pressable style={styles.admin} onPress={() => Linking.openURL(ADMIN_URL)} accessibilityRole="link">
      <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '700' }]}>{t('profile.admin')}</Text>
        <Text style={typography.caption}>{t('profile.adminText')}</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

/** Regatas, podios y victorias. */
export function ProfileStats({ stats }: { stats: SailorProfile['stats'] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stats}>
      <Stat value={stats.regattas} label={t('profile.statsRegattas')} />
      <Stat value={stats.podiums} label={t('profile.statsPodiums')} />
      <Stat value={stats.wins} label={t('profile.statsWins')} />
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={typography.caption}>{label}</Text>
    </View>
  );
}

/** Título de una tarjeta con un enlace a la derecha («Editar», «+ Agregar»). */
function CardHeader({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
  return (
    <View style={styles.cardHeader}>
      <Text style={typography.label}>{title}</Text>
      <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
        <Text style={styles.link}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** Bio, nivel, desde cuándo navega, región, club, ciudad y si está disponible como tripulante. */
export function SailorCard({ profile }: { profile: SailorProfile }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader title={t('profile.sailorProfile')} action={t('profile.edit')} onAction={() => router.push('/profile/edit')} />
      <Text style={[typography.body, !profile.bio && { color: colors.textMuted }]}>{profile.bio || t('profile.emptyBio')}</Text>
      <InfoRow label={t('profile.level')} value={profile.experience_level ? t(`sailor.experience.${profile.experience_level}`) : null} />
      <InfoRow label={t('profile.sailingSince')} value={profile.sailing_since?.toString()} />
      <InfoRow label={t('editProfile.region')} value={profile.region?.name} />
      <InfoRow label={t('profile.club')} value={profile.home_club?.name} />
      <InfoRow label={t('profile.city')} value={profile.city} />
      {profile.available_as_crew && (
        <View style={[styles.inline, { marginTop: spacing.xs }]}>
          <Ionicons name="people" size={16} color={colors.success} />
          <Text style={[typography.caption, { color: colors.success }]}>{t('profile.availableAsCrew')}</Text>
        </View>
      )}
    </Card>
  );
}

/** Roles a bordo y clases en las que navega, como chips (cada tarjeta solo si hay alguno). */
export function RolesAndClasses({ profile }: { profile: SailorProfile }) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  return (
    <>
      {profile.roles.length > 0 && (
        <ChipsCard title={t('profile.roles')}>
          {profile.roles.map((role) => (
            <Chip key={role} label={t(`sailor.roles.${role}`)} />
          ))}
        </ChipsCard>
      )}
      {profile.boat_classes.length > 0 && (
        <ChipsCard title={t('profile.classes')}>
          {profile.boat_classes.map((slug) => (
            <Chip key={slug} label={className(classes, slug)} />
          ))}
        </ChipsCard>
      )}
    </>
  );
}

function ChipsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Text style={typography.label}>{title}</Text>
      <ChipGroup>{children}</ChipGroup>
    </Card>
  );
}

/** Mis barcos, con el botón para sumar uno. */
export function MyBoatsCard({ boats }: { boats: BoatSummary[] }) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  return (
    <Card>
      <CardHeader title={t('boats.myBoats')} action={`+ ${t('boats.add')}`} onAction={() => router.push('/boats/edit')} />
      {boats.length === 0 ? (
        <Text style={typography.caption}>{t('boats.empty')}</Text>
      ) : (
        boats.map((boat) => <BoatRow key={boat.id} boat={boat} classLabel={className(classes, boat.boat_class)} />)
      )}
    </Card>
  );
}

/** Mis resultados, con el botón para cargar uno. */
export function MyResultsCard({ results }: { results: RaceResult[] }) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  return (
    <Card>
      <CardHeader title={t('profile.results')} action={`+ ${t('profile.addResult')}`} onAction={() => router.push('/profile/result')} />
      {results.length === 0 ? (
        <Text style={typography.caption}>{t('profile.noResults')}</Text>
      ) : (
        results.map((result) => <ResultRow key={result.id} result={result} classLabel={className(classes, result.boat_class)} />)
      )}
    </Card>
  );
}

/** Elegir el idioma de la app. */
export function LanguageCard() {
  const { t } = useTranslation();
  return (
    <Card>
      <Text style={typography.label}>{t('profile.language')}</Text>
      <LanguagePicker />
    </Card>
  );
}

/** Política de privacidad y términos (las tiendas piden que estén a mano en la app). */
export function LegalLinks() {
  const { t } = useTranslation();
  return (
    <View style={styles.legalRow}>
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[key]', params: { key: 'privacy' } })} hitSlop={8}>
        <Text style={styles.legalLink}>{t('legal.privacy')}</Text>
      </Pressable>
      <Text style={typography.caption}>·</Text>
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[key]', params: { key: 'terms' } })} hitSlop={8}>
        <Text style={styles.legalLink}>{t('legal.terms')}</Text>
      </Pressable>
    </View>
  );
}

/** Usuarios bloqueados y borrar la cuenta (al final del perfil). */
export function AccountLinks() {
  const { t } = useTranslation();
  return (
    <>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push('/profile/blocked')}
        style={({ pressed }) => [styles.accountLink, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="ban-outline" size={16} color={colors.textMuted} />
        <Text style={[styles.accountLinkText, { color: colors.textMuted }]}>{t('moderation.blockedTitle')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/profile/delete-account')}
        style={({ pressed }) => [styles.accountLink, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="trash-outline" size={16} color={colors.danger} />
        <Text style={styles.accountLinkText}>{t('deleteAccount.title')}</Text>
      </Pressable>
    </>
  );
}

/** Etiqueta a la izquierda y valor a la derecha; no se muestra si no hay valor. */
function InfoRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={typography.caption}>{label}</Text>
      <Text style={[typography.body, { flexShrink: 1, textAlign: 'right' }]}>{value}</Text>
    </View>
  );
}

function BoatRow({ boat, classLabel }: { boat: BoatSummary; classLabel: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/boats/[id]', params: { id: String(boat.id) } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.square}>
        {boat.cover ? <Image source={{ uri: boat.cover }} style={styles.cover} /> : <Ionicons name="boat-outline" size={22} color={colors.primary} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '600' }]} numberOfLines={1}>
          {boat.name}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {[boat.sail_number, classLabel, boat.home_port].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

/** Puesto (resaltado si es podio), regata, año, clase y tamaño de la flota. */
function ResultRow({ result, classLabel }: { result: RaceResult; classLabel: string }) {
  const { t } = useTranslation();
  const podium = result.position <= 3;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/profile/result', params: { id: String(result.id) } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.square, podium && styles.podium]}>
        <Text style={[styles.positionText, podium && { color: '#fff' }]}>{result.position}º</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { fontWeight: '600' }]} numberOfLines={1}>
          {result.event_name}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {[result.date.slice(0, 4), classLabel, result.fleet_size ? t('result.of', { count: result.fleet_size }) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  guest: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.md },
  guestAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.sm },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.surface,
  },
  bannerText: { flex: 1, color: colors.text, fontSize: 14 },
  bannerAction: { color: colors.warning, fontWeight: '700', fontSize: 14 },
  admin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statValue: { color: colors.text, fontSize: 24, fontWeight: '800' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  square: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  podium: { backgroundColor: colors.primary, borderColor: colors.primary },
  cover: { width: 44, height: 44 },
  positionText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm },
  legalLink: { color: colors.textMuted, fontSize: 13, textDecorationLine: 'underline' },
  accountLink: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, padding: spacing.sm },
  accountLinkText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
});
