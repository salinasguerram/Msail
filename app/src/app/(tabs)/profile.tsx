/**
 * Pestaña Perfil. Sin sesión: invitación a crear cuenta o entrar, el idioma y los enlaces legales. Con sesión: avatar,
 * Premium, números, datos de navegante, fotos, mis barcos y mis resultados, y al final salir y borrar la cuenta.
 *
 * Las tarjetas están en components/profile/ProfileCards y las fotos en components/profile/useProfilePhotos.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { getMyBoats, type BoatSummary } from '@/api/boats';
import { getMyProfile, type SailorProfile } from '@/api/profiles';
import { useAuth, type User } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PhotoGallery } from '@/components/PhotoGallery';
import { PremiumEntry } from '@/components/Premium';
import {
  AccountLinks,
  AdminLink,
  GuestCard,
  LanguageCard,
  LegalLinks,
  MyBoatsCard,
  MyResultsCard,
  ProfileStats,
  RolesAndClasses,
  SailorCard,
  VerifyEmailBanner,
} from '@/components/profile/ProfileCards';
import { useProfilePhotos } from '@/components/profile/useProfilePhotos';
import { Screen } from '@/components/Screen';
import { colors, spacing, typography } from '@/theme';

export default function ProfileScreen() {
  const { user } = useAuth();

  if (!user) {
    return (
      <Screen>
        <GuestCard />
        <LanguageCard />
        <LegalLinks />
      </Screen>
    );
  }

  return <SignedInProfile user={user} />;
}

function SignedInProfile({ user }: { user: User }) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const [profile, setProfile] = useState<SailorProfile | null>(null);
  const [boats, setBoats] = useState<BoatSummary[]>([]);
  const [failed, setFailed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const photos = useProfilePhotos(profile, (change) => setProfile((p) => (p ? change(p) : p)));

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([getMyProfile(), getMyBoats()])
      .then(([p, b]) => {
        setProfile(p);
        setBoats(b);
      })
      .catch(() => setFailed(true));
  }, []);

  // Recarga al volver de editar el perfil, un barco o un resultado.
  useFocusEffect(load);

  const initials = `${user.first_name[0] ?? ''}${user.last_name[0] ?? ''}`.toUpperCase() || user.email[0].toUpperCase();

  async function signOut() {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
  }

  return (
    <Screen>
      {!user.email_verified && <VerifyEmailBanner />}

      <Card style={styles.header}>
        <Avatar uri={profile?.avatar} initials={initials} loading={photos.avatarBusy} onPress={profile ? photos.changeAvatar : undefined} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={typography.heading}>
            {user.first_name} {user.last_name}
          </Text>
          <Text style={typography.caption}>{user.email}</Text>
          {user.email_verified && (
            <View style={styles.inline}>
              <Ionicons name="checkmark-circle" size={14} color={colors.success} />
              <Text style={[typography.caption, { color: colors.success }]}>{t('profile.verified')}</Text>
            </View>
          )}
        </View>
      </Card>

      {user.is_staff ? <AdminLink /> : null}

      <PremiumEntry active={!!user.is_premium} text={user.is_premium ? t('premium.profileActive') : t('premium.profileInvite')} />

      {!profile && !failed && <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xl }} />}

      {failed && (
        <Card style={{ alignItems: 'center' }}>
          <Text style={typography.caption}>{t('profile.loadError')}</Text>
          <Button title={t('profile.retry')} variant="ghost" onPress={load} />
        </Card>
      )}

      {profile && (
        <>
          <ProfileStats stats={profile.stats} />
          <SailorCard profile={profile} />
          <RolesAndClasses profile={profile} />

          <Card>
            <Text style={typography.label}>{t('photos.title')}</Text>
            {profile.photos.length === 0 ? <Text style={typography.caption}>{t('photos.emptyProfile')}</Text> : null}
            <PhotoGallery
              photos={profile.photos}
              editable
              uploading={photos.uploading}
              onAdd={photos.addPhoto}
              onDelete={(photo) => photos.removePhoto(photo.id)}
            />
            {photos.photoError ? <Text style={{ color: colors.danger }}>{photos.photoError}</Text> : null}
          </Card>

          <MyBoatsCard boats={boats} />
          <MyResultsCard results={profile.results} />
        </>
      )}

      <LanguageCard />
      <Button title={t('profile.logout')} variant="secondary" loading={loggingOut} onPress={signOut} />
      <LegalLinks />
      <AccountLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
