import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { getOrder, orderAction, type Order } from '@/api/store';
import { errorMessage } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { Screen } from '@/components/Screen';
import { OrderStatusBadge, ProductImage, useMoney } from '@/components/StoreParts';
import { TextField } from '@/components/TextField';
import { colors, fonts, spacing, typography } from '@/theme';

export default withAuth(OrderScreen);

/**
 * Un pedido de la Tienda, visto por el comprador o por el vendedor:
 * el avance (pagado → enviado → recibido → pago al vendedor), lo comprado, la entrega y lo que toca hacer.
 */
function OrderScreen() {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const { confirm, notify } = useDialogs();
  const { id, checkout } = useLocalSearchParams<{ id: string; checkout?: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claim, setClaim] = useState('');
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(() => getOrder(id).then(setOrder).catch(setError), [id]);
  useEffect(() => {
    load();
  }, [load]);
  // Al volver de pagar, Stripe avisa al servidor en unos segundos: se vuelve a pedir un par de veces.
  useEffect(() => {
    if (checkout !== 'success' || order?.status !== 'pending') return undefined;
    const timer = setTimeout(load, 3000);
    return () => clearTimeout(timer);
  }, [checkout, order, load]);

  const run = async (action: Parameters<typeof orderAction>[1], body?: Parameters<typeof orderAction>[2], done?: string) => {
    if (!order) return;
    setBusy(true);
    try {
      setOrder(await orderAction(order.id, action, body));
      if (done) notify(done, 'success');
      setClaimOpen(false);
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error || !order) {
    return (
      <Screen>
        {error ? (
          <Text style={[typography.body, { textAlign: 'center' }]}>{errorMessage(error, t)}</Text>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
        )}
      </Screen>
    );
  }

  const buyer = order.role === 'buyer';
  const pickup = order.shipping_kind === 'pickup';
  const date = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const closed = order.status === 'canceled' || order.status === 'refunded';
  const steps = [
    { key: 'paid', label: t('store.steps.paid'), at: order.paid_at },
    { key: 'shipped', label: pickup ? t('store.steps.ready') : t('store.steps.shipped'), at: order.shipped_at },
    { key: 'delivered', label: t('store.steps.delivered'), at: order.delivered_at },
    { key: 'released', label: buyer ? t('store.steps.closed') : t('store.steps.released'), at: order.released_at },
  ];

  return (
    <Screen>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.number}>{order.number}</Text>
          <Text style={typography.caption}>
            {buyer ? order.seller_name : t('store.sale')} · {date(order.created_at)}
          </Text>
        </View>
        <OrderStatusBadge status={order.status} role={order.role} />
      </View>

      {order.status === 'pending' ? (
        <Card style={{ gap: spacing.sm }}>
          <Text style={typography.body}>{checkout === 'success' ? t('store.confirmingPayment') : t('store.waitingPayment')}</Text>
          {checkout === 'success' ? (
            <Button title={t('premium.refresh')} variant="ghost" onPress={load} />
          ) : (
            <Button title={t('store.cancelOrder')} variant="ghost" loading={busy} onPress={() => run('cancel')} />
          )}
        </Card>
      ) : null}

      {!closed && order.status !== 'pending' ? (
        <Card style={{ gap: spacing.sm }}>
          {steps.map((step, i) => (
            <View key={step.key} style={styles.step}>
              <Ionicons
                name={step.at ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={step.at ? colors.success : colors.textMuted}
              />
              <Text style={[typography.body, { flex: 1 }, !step.at && { color: colors.textMuted }]}>{step.label}</Text>
              <Text style={typography.caption}>{date(step.at) ?? (i === 3 && !buyer ? t('store.afterDelivery') : '')}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      {closed ? (
        <Card>
          <Text style={typography.body}>
            {order.status === 'refunded' ? t('store.refundedText', { amount: money(order.total, order.currency) }) : t('store.canceledText')}
          </Text>
        </Card>
      ) : null}

      {order.has_claim ? (
        <Card style={{ gap: spacing.xs, borderColor: colors.danger }}>
          <Text style={[typography.label, { color: colors.danger }]}>{t('store.claim')}</Text>
          <Text style={typography.body}>{order.claim}</Text>
          <Text style={typography.caption}>{t('store.claimReview')}</Text>
        </Card>
      ) : null}

      <Card style={{ gap: spacing.md }}>
        {order.items.map((item) => (
          <View key={`${item.product}-${item.title}`} style={styles.item}>
            <ProductImage uri={item.cover} category="other" style={styles.thumb} iconSize={20} />
            <View style={{ flex: 1 }}>
              <Text style={typography.body}>{item.title}</Text>
              <Text style={typography.caption}>
                {item.quantity} × {money(item.unit_price, order.currency)}
              </Text>
            </View>
            <Text style={typography.body}>{money(item.line_total, order.currency)}</Text>
          </View>
        ))}
        <Line label={order.shipping_name} value={Number(order.shipping_cost) ? money(order.shipping_cost, order.currency) : t('store.free')} />
        <Line label={t('store.total')} value={money(order.total, order.currency)} strong />
        {!buyer && order.commission !== undefined ? (
          <>
            <Line label={t('store.commission')} value={`− ${money(order.commission, order.currency)}`} />
            <Line label={t('store.youReceive')} value={money(order.seller_payout ?? 0, order.currency)} strong />
          </>
        ) : null}
      </Card>

      {/* Entrega: el vendedor ve a quién y dónde; el comprador, el seguimiento. */}
      {order.status !== 'pending' ? (
        <Card style={{ gap: spacing.xs }}>
          <Text style={typography.label}>{pickup ? t('store.pickup') : t('store.shippingTo')}</Text>
          {order.ship_to_name ? <Text style={typography.body}>{order.ship_to_name}</Text> : null}
          {order.ship_to_address ? <Text style={typography.body}>{order.ship_to_address}</Text> : null}
          {!buyer && order.ship_to_phone ? <Text style={typography.caption}>{order.ship_to_phone}</Text> : null}
          {pickup ? <Text style={typography.caption}>{order.shipping_name}</Text> : null}
          {order.tracking_number ? (
            <Text style={typography.body}>{t('store.tracking', { carrier: order.carrier, number: order.tracking_number })}</Text>
          ) : null}
          {order.seller_note ? <Text style={typography.caption}>{order.seller_note}</Text> : null}
        </Card>
      ) : null}

      {/* Vendedor: despachar o cancelar. */}
      {!buyer && order.status === 'paid' ? (
        <Card style={{ gap: spacing.md }}>
          <Text style={typography.label}>{pickup ? t('store.markReady') : t('store.markShipped')}</Text>
          {!pickup ? (
            <>
              <TextField label={t('store.carrier')} value={carrier} onChangeText={setCarrier} placeholder={t('store.carrierHint')} />
              <TextField label={t('store.trackingNumber')} value={tracking} onChangeText={setTracking} autoCapitalize="characters" />
            </>
          ) : null}
          <TextField
            label={t('store.noteToBuyer')}
            value={note}
            onChangeText={setNote}
            placeholder={pickup ? t('store.pickupNoteHint') : ''}
            multiline
          />
          <Button
            title={pickup ? t('store.markReady') : t('store.markShipped')}
            loading={busy}
            onPress={() => run('ship', { carrier, tracking_number: tracking, note }, t('store.buyerNotified'))}
          />
          <Button
            title={t('store.cancelAndRefund')}
            variant="ghost"
            onPress={async () => {
              const ok = await confirm({
                title: t('store.cancelAndRefund'),
                message: t('store.cancelAndRefundText'),
                confirmLabel: t('store.cancelAndRefund'),
                destructive: true,
              });
              if (ok) run('cancel', undefined, t('store.refunded'));
            }}
          />
        </Card>
      ) : null}

      {/* Comprador: confirmar que llegó o reclamar. */}
      {buyer && (order.status === 'paid' || order.status === 'shipped') ? (
        <Card style={{ gap: spacing.md }}>
          {!order.has_claim ? <Text style={typography.caption}>{t('store.receivedHint', { days: order.release_days })}</Text> : null}
          <Button
            title={t('store.received')}
            loading={busy}
            onPress={async () => {
              const ok = await confirm({ title: t('store.received'), message: t('store.receivedConfirm'), confirmLabel: t('store.received') });
              if (ok) run('received', undefined, t('store.thanks'));
            }}
          />
          {!order.has_claim ? (
            claimOpen ? (
              <>
                <TextField label={t('store.whatHappened')} value={claim} onChangeText={setClaim} multiline />
                <Button title={t('store.sendClaim')} variant="secondary" loading={busy} onPress={() => run('claim', { text: claim }, t('store.claimSent'))} />
              </>
            ) : (
              <Button title={t('store.problem')} variant="ghost" onPress={() => setClaimOpen(true)} />
            )
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={[typography.body, { flex: 1 }, !strong && { color: colors.textMuted }]}>{label}</Text>
      <Text style={[typography.body, strong && { fontWeight: '700' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  number: { color: colors.text, fontFamily: fonts.display, fontSize: 24 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 48, height: 48 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
