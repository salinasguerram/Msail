/**
 * Listas de la página de una regata: documentos (aviso de regata, instrucciones...), noticias, tracks de las
 * carreras, profesionales y la galería. Cada tarjeta se esconde sola si no hay nada que mostrar.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { EventDetail, EventDocument } from '@/api/events';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EventGallery } from '@/components/EventGallery';
import { NewsRow } from '@/components/NewsCards';
import { colors, radius, spacing, typography } from '@/theme';

type EventProp = { event: EventDetail };

/** Documentos oficiales: PDF subidos (con su peso) o enlaces externos. */
export function EventDocuments({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.documents.length) return null;
  const detail = (document: EventDocument) =>
    [
      t(`event.documentKinds.${document.kind}`),
      document.source === 'link' ? t('event.externalLink') : document.size_kb ? `${document.size_kb} KB` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <Card>
      <Text style={typography.label}>{t('event.documents')}</Text>
      {event.documents.map((document) => (
        <Pressable
          key={document.id}
          accessibilityRole="link"
          accessibilityHint={t('event.openDocument')}
          onPress={() => Linking.openURL(document.url)}
          style={({ pressed }) => [styles.document, pressed && { opacity: 0.7 }]}
        >
          <View style={styles.pdfIcon}>
            <Ionicons name="document-text-outline" size={20} color={colors.primary} />
            <Text style={styles.pdfText}>PDF</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[typography.body, { fontWeight: '600' }]}>{document.title}</Text>
            <Text style={typography.caption}>{detail(document)}</Text>
          </View>
          <Ionicons name={document.source === 'link' ? 'open-outline' : 'download-outline'} size={18} color={colors.textMuted} />
        </Pressable>
      ))}
    </Card>
  );
}

/** Las últimas noticias de la regata y, si hay más, el botón a todas. */
export function EventNews({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.news_count) return null;
  return (
    <Card>
      <Text style={typography.label}>{t('event.news', { count: event.news_count })}</Text>
      <View>
        {event.news.map((article) => (
          <NewsRow key={article.id} article={article} />
        ))}
      </View>
      {event.news_count > event.news.length ? (
        <Button
          title={t('event.allNews', { count: event.news_count })}
          variant="secondary"
          onPress={() => router.push({ pathname: '/news', params: { event: event.slug } })}
        />
      ) : null}
    </Card>
  );
}

/** Track de cada carrera: la repetición con el GPS de cada barco (lo que Miguel llama trackdays). */
export function EventTracks({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.tracks?.length) return null;
  return (
    <Card>
      <Text style={typography.label}>{t('track.section')}</Text>
      {event.tracks.map((race) => (
        <Pressable
          key={race.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/events/track/[id]', params: { id: String(race.id) } })}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="navigate-circle-outline" size={22} color="#2fd4e0" />
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { fontWeight: '700' }]}>{race.name}</Text>
            <Text style={typography.caption}>
              {t('track.boats', { count: race.boats })}
              {race.is_demo ? ` · ${t('track.demoShort')}` : ''}
            </Text>
          </View>
          <Text style={styles.trackLink}>{t('track.watch')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
    </Card>
  );
}

/** Profesionales de la regata (los que cargó el equipo) o, si no hay, los más cercanos a la sede. */
export function EventProfessionals({ event }: EventProp) {
  const { t } = useTranslation();
  const pros = event.professionals;
  if (!pros?.items.length) return null;
  return (
    <Card>
      <Text style={typography.label}>{t(pros.linked ? 'event.professionals' : 'event.professionalsNearby')}</Text>
      {pros.items.map((pro) => (
        <Pressable
          key={pro.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/professionals/[slug]', params: { slug: pro.slug } })}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="construct-outline" size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { fontWeight: '700' }]}>{pro.name}</Text>
            <Text style={typography.caption} numberOfLines={1}>
              {[
                pro.specialties.map((s) => s.name).join(' · '),
                pro.city,
                pro.distance_km !== undefined ? t('event.km', { km: pro.distance_km }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
      <Button title={t('event.allProfessionals')} variant="secondary" onPress={() => router.navigate('/professionals')} />
    </Card>
  );
}

/** Algunas fotos y videos de la regata y, si hay más, el botón a la galería completa. */
export function EventMedia({ event }: EventProp) {
  const { t } = useTranslation();
  if (!event.media_count) return null;
  return (
    <Card>
      <Text style={typography.label}>{t('gallery.section', { count: event.media_count })}</Text>
      <EventGallery media={event.media_preview} />
      {event.media_count > event.media_preview.length ? (
        <Button
          title={t('gallery.seeAll', { count: event.media_count })}
          variant="secondary"
          onPress={() => router.push({ pathname: '/events/gallery/[slug]', params: { slug: event.slug } })}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  trackLink: { color: '#2fd4e0', fontWeight: '700', fontSize: 13 },
  document: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pdfIcon: {
    width: 44,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfText: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
});
