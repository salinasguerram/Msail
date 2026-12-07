/**
 * Página de una regata. Sin Premium se ve la cabecera (nombre, estado y el botón para seguirla); el resto queda
 * borroso con el cartel para suscribirse (el servidor tampoco manda esos datos).
 *
 * Cada tarjeta está en components/eventPage y se esconde sola si no tiene nada que mostrar. Las regatas terminadas
 * muestran los resultados arriba; las demás, más abajo.
 */

import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Text } from 'react-native';

import { ApiError } from '@/api/client';
import { getEvent, type EventDetail } from '@/api/events';
import { errorMessage } from '@/auth/errors';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { DemoNotice } from '@/components/DemoNotice';
import {
  EventAbout,
  EventCategories,
  EventDates,
  EventEntry,
  EventOrganizer,
  EventPlace,
  EventWatersCard,
} from '@/components/eventPage/EventDetails';
import { EventHeader } from '@/components/eventPage/EventHeader';
import { EventDocuments, EventMedia, EventNews, EventProfessionals, EventTracks } from '@/components/eventPage/EventLists';
import { EventResults, EventSailors } from '@/components/EventResults';
import { PremiumGate, usePremiumLocked } from '@/components/Premium';
import { Screen } from '@/components/Screen';
import { colors, spacing, typography } from '@/theme';
import { goBack } from '@/utils/navigation';

export default function EventScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const locked = usePremiumLocked();

  const load = useCallback(() => {
    getEvent(slug).then(setEvent).catch(setError);
  }, [slug]);

  useEffect(load, [load]);

  const retry = () => {
    setError(null);
    load();
  };

  // El encabezado (y la pestaña del navegador, en la web) muestra el nombre de la regata.
  useLayoutEffect(() => {
    if (event) navigation.setOptions({ title: event.name });
  }, [navigation, event]);

  if (!event) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <Screen>
        {error ? (
          <Card style={{ alignItems: 'center' }}>
            <Text style={typography.body}>{notFound ? t('event.notFound') : errorMessage(error, t)}</Text>
            <Button
              title={notFound ? t('event.backToCalendar') : t('profile.retry')}
              variant="ghost"
              onPress={notFound ? () => goBack('/races') : retry}
            />
          </Card>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
        )}
      </Screen>
    );
  }

  const finished = event.status === 'finished';
  const results = (
    <>
      <EventResults event={event} />
      <EventSailors sailors={event.msail_sailors} />
    </>
  );

  return (
    <Screen>
      {event.is_demo ? <DemoNotice text={t('ranking.demoEvent')} /> : null}
      <EventHeader event={event} onChange={setEvent} />

      <PremiumGate locked={locked} title={t('premium.gate.eventTitle')} text={t('premium.gate.eventText')}>
        {finished ? results : null}
        <EventDates event={event} />
        <EventEntry event={event} />
        <EventPlace event={event} />
        <EventWatersCard event={event} />
        <EventOrganizer event={event} />
        <EventCategories event={event} />
        {!finished ? results : null}
        <EventDocuments event={event} />
        <EventNews event={event} />
        <EventTracks event={event} />
        <EventProfessionals event={event} />
        <EventMedia event={event} />
        <EventAbout event={event} />
        {event.website ? <Button title={t('event.website')} onPress={() => Linking.openURL(event.website)} /> : null}
      </PremiumGate>
    </Screen>
  );
}
