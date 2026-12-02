import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { goHome } from '@/components/HomeLogo';
import { Screen } from '@/components/Screen';
import { colors, spacing, typography } from '@/theme';

/** Dirección que no existe en la app (link mal escrito o página que ya no está). */
export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Stack.Screen options={{ title: t('common.notFoundTitle') }} />
      <Card style={{ alignItems: 'center', gap: spacing.md }}>
        <Ionicons name="compass-outline" size={40} color={colors.textMuted} />
        <View style={{ gap: spacing.xs, alignItems: 'center' }}>
          <Text style={[typography.heading, { textAlign: 'center' }]}>{t('common.notFoundTitle')}</Text>
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('common.notFoundText')}</Text>
        </View>
        <Button title={t('common.backHome')} onPress={goHome} />
      </Card>
    </Screen>
  );
}
