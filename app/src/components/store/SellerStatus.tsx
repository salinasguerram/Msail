/**
 * Estado de la tienda en el panel del vendedor: esperando aprobación, rechazada o suspendida (con la nota del
 * equipo) o aprobada, con los cobros de Stripe conectados o por conectar.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { openSellerStripe, type MySeller } from '@/api/store';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { openExternal } from '@/components/StoreParts';
import { colors, spacing, typography } from '@/theme';

export function SellerStatus({ seller, returnedFromStripe }: { seller: MySeller; returnedFromStripe: boolean }) {
  const { t } = useTranslation();
  const { notify } = useDialogs();
  const [busy, setBusy] = useState(false);

  /** Abre Stripe: para terminar de cargar los datos o, ya conectado, su panel de cobros. */
  async function openStripe() {
    setBusy(true);
    try {
      openExternal((await openSellerStripe()).url);
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (seller.status === 'pending') {
    return <Notice icon="time-outline" color={colors.warning} title={t('store.pendingTitle')} text={t('store.pendingText')} />;
  }
  if (seller.status === 'rejected' || seller.status === 'suspended') {
    return (
      <Notice
        icon="alert-circle-outline"
        color={colors.danger}
        title={t(seller.status === 'rejected' ? 'store.rejectedTitle' : 'store.suspendedTitle')}
        text={seller.review_note || t('store.contactUs')}
      />
    );
  }

  const ready = seller.stripe_ready;
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.row}>
        <Ionicons name={ready ? 'checkmark-circle' : 'card-outline'} size={24} color={ready ? colors.success : colors.warning} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.body, { fontWeight: '700' }]}>{ready ? t('store.stripeReady') : t('store.stripeMissing')}</Text>
          <Text style={typography.caption}>
            {ready
              ? t('store.stripeReadyText', { commission: Number(seller.commission) })
              : returnedFromStripe
                ? t('store.stripeIncomplete')
                : t('store.stripeMissingText')}
          </Text>
        </View>
      </View>
      <Button
        title={ready ? t('store.stripeDashboard') : t('store.stripeConnect')}
        variant={ready ? 'secondary' : 'primary'}
        loading={busy}
        onPress={openStripe}
      />
    </Card>
  );
}

function Notice({ icon, color, title, text }: { icon: 'time-outline' | 'alert-circle-outline'; color: string; title: string; text: string }) {
  return (
    <Card style={{ gap: spacing.xs, borderColor: color }}>
      <View style={styles.row}>
        <Ionicons name={icon} size={22} color={color} />
        <Text style={[typography.body, { fontWeight: '700', flex: 1 }]}>{title}</Text>
      </View>
      <Text style={typography.caption}>{text}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
