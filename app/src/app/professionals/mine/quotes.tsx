/**
 * Pedidos de presupuesto que recibe mi servicio: el profesional ve qué necesita cada navegante y sus datos de
 * contacto, y le responde desde acá (al navegante le llega el aviso y un email) o cierra el pedido.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { answerQuote, getReceivedQuotes, type QuoteStatus, type ReceivedQuote } from '@/api/professionals';
import { errorMessage, fieldErrors } from '@/auth/errors';
import { withAuth } from '@/auth/withAuth';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { useDialogs } from '@/components/Dialogs';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { colors, radius, spacing, typography } from '@/theme';

const STATUS_COLORS: Record<QuoteStatus, string> = {
  pending: colors.warning,
  sent: colors.warning,
  answered: colors.success,
  closed: colors.textMuted,
  cancelled: colors.textMuted,
};

export default withAuth(ReceivedQuotesScreen);

function ReceivedQuotesScreen() {
  const { t } = useTranslation();
  const [quotes, setQuotes] = useState<ReceivedQuote[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const fetchQuotes = useCallback(
    () =>
      getReceivedQuotes()
        .then((data) => setQuotes(data.results))
        .catch(setError),
    [],
  );
  useEffect(() => {
    fetchQuotes();
  }, [fetchQuotes]);

  if (!quotes) {
    return (
      <Screen>
        {error ? (
          <Card style={{ alignItems: 'center' }}>
            <Text style={typography.body}>{errorMessage(error, t)}</Text>
            <Button title={t('profile.retry')} variant="ghost" onPress={() => fetchQuotes()} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
        )}
      </Screen>
    );
  }

  const replace = (updated: ReceivedQuote) => setQuotes((list) => list?.map((q) => (q.id === updated.id ? updated : q)) ?? null);

  return (
    <Screen>
      {quotes.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="mail-open-outline" size={28} color={colors.textMuted} />
          <Text style={[typography.body, { textAlign: 'center' }]}>{t('myService.quotesEmpty')}</Text>
        </Card>
      ) : null}
      {quotes.map((quote) => (
        <QuoteCard key={quote.id} quote={quote} onChange={replace} />
      ))}
    </Screen>
  );
}

function QuoteCard({ quote, onChange }: { quote: ReceivedQuote; onChange: (quote: ReceivedQuote) => void }) {
  const { t, i18n } = useTranslation();
  const { confirm, notify } = useDialogs();
  const [answering, setAnswering] = useState(false);
  const [text, setText] = useState(quote.response);
  const [fieldError, setFieldError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const date = (value: string) => new Date(value).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
  const neededBy = quote.needed_by ? new Date(`${quote.needed_by}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  const status = quote.status === 'pending' ? 'sent' : quote.status;

  async function send(close = false) {
    if (close) {
      const ok = await confirm({ title: t('myService.closeConfirm'), message: t('myService.closeHint'), confirmLabel: t('myService.close'), destructive: true });
      if (!ok) return;
    }
    setBusy(true);
    setFieldError(undefined);
    try {
      onChange(await answerQuote(quote.id, close ? { close: true, response: text.trim() !== quote.response ? text : undefined } : { response: text }));
      setAnswering(false);
      notify(t(close ? 'myService.closed' : 'myService.answered'));
    } catch (e) {
      const fields = fieldErrors(e) as Record<string, string> | null;
      if (fields?.response) setFieldError(fields.response);
      else notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.body, { fontWeight: '700' }]}>{quote.contact_name}</Text>
          <Text style={typography.caption}>{[quote.specialty, date(quote.created_at)].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={[styles.status, { borderColor: STATUS_COLORS[quote.status] }]}>
          <Text style={[styles.statusText, { color: STATUS_COLORS[quote.status] }]}>{t(`myService.status.${status}`)}</Text>
        </View>
      </View>

      <Text style={typography.body}>{quote.details}</Text>
      {[
        quote.boat_description ? { icon: 'boat-outline' as const, text: quote.boat_description } : null,
        quote.location ? { icon: 'location-outline' as const, text: quote.location } : null,
        neededBy ? { icon: 'calendar-outline' as const, text: t('myService.neededBy', { date: neededBy }) } : null,
      ]
        .filter((x) => x !== null)
        .map((x) => (
          <View key={x.icon} style={styles.fact}>
            <Ionicons name={x.icon} size={15} color={colors.textMuted} />
            <Text style={[typography.caption, { flex: 1 }]}>{x.text}</Text>
          </View>
        ))}

      {/* Contacto del navegante: se lo compartió al pedir el presupuesto. */}
      {quote.status !== 'cancelled' ? (
        <View style={styles.contact}>
          <Button title={quote.contact_email} variant="ghost" onPress={() => Linking.openURL(`mailto:${quote.contact_email}`)} />
          {quote.contact_phone ? (
            <Button title={quote.contact_phone} variant="ghost" onPress={() => Linking.openURL(`tel:${quote.contact_phone.replace(/\s/g, '')}`)} />
          ) : null}
        </View>
      ) : (
        <Text style={typography.caption}>{t('myService.cancelledBySailor')}</Text>
      )}

      {quote.response && !answering ? (
        <View style={styles.response}>
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.primary} />
          <Text style={[typography.body, { flex: 1 }]}>{quote.response}</Text>
        </View>
      ) : null}

      {answering ? (
        <View style={{ gap: spacing.sm }}>
          <TextField
            label={t('myService.yourAnswer')}
            value={text}
            onChangeText={setText}
            placeholder={t('myService.answerPlaceholder')}
            multiline
            maxLength={2000}
            error={fieldError}
            style={{ minHeight: 110, paddingTop: spacing.md, textAlignVertical: 'top' }}
          />
          <Text style={typography.caption}>{t('myService.answerHint')}</Text>
          <Button title={t('myService.send')} onPress={() => send()} loading={busy} disabled={text.trim().length < 2} />
          <Button title={t('store.cancel')} variant="ghost" onPress={() => setAnswering(false)} />
        </View>
      ) : quote.can_answer ? (
        <View style={{ gap: spacing.xs }}>
          <Button title={t(quote.response ? 'myService.editAnswer' : 'myService.answer')} onPress={() => setAnswering(true)} />
          <Button title={t('myService.close')} variant="ghost" onPress={() => send(true)} loading={busy} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  status: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontSize: 12, fontWeight: '700' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  contact: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  response: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
});
