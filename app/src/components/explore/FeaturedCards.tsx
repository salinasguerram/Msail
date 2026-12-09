/**
 * Inicio, debajo del buscador: el enlace «Ver noticias» y las dos tarjetas destacadas (Crucero, Regatas…), que se
 * cargan en el panel (Noticias → Destacados del inicio). Si faltan, se completan con la noticia de portada y la próxima
 * regata destacada.
 *
 * Cada tarjeta: etiqueta, título, bajada y foto (o la miniatura del video). Con video muestra el botón de reproducir
 * y lo abre; con regata, «Ver regata» abre su ficha; si no, abre el link que se cargó.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getHomeFeatures, type HomeFeature } from '@/api/news';
import { colors, fonts, radius, spacing } from '@/theme';

export function NewsLink() {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/news')}
      hitSlop={6}
      style={({ pressed }) => [styles.newsLink, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.newsText}>{t('explore.seeNews')}</Text>
      <Ionicons name="arrow-forward" size={16} color={colors.text} />
    </Pressable>
  );
}

export function FeaturedCards() {
  const [cards, setCards] = useState<HomeFeature[]>([]);
  useEffect(() => {
    getHomeFeatures()
      .then(setCards)
      .catch(() => {});
  }, []);
  if (!cards.length) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      {cards.map((card) => (
        <FeaturedCard key={card.id} card={card} />
      ))}
    </View>
  );
}

function FeaturedCard({ card }: { card: HomeFeature }) {
  const { t } = useTranslation();
  const label = card.label || (card.kind === 'news' ? t('explore.cardNews') : card.kind === 'regatta' ? t('explore.cardRegattas') : '');
  const open = () => {
    if (card.video_url) Linking.openURL(card.video_url);
    else if (card.event) router.push({ pathname: '/events/[slug]', params: { slug: card.event.slug } });
    else if (card.article) router.push({ pathname: '/news/[slug]', params: { slug: card.article.slug } });
    else if (card.link_url) Linking.openURL(card.link_url);
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${card.title}`}
      onPress={open}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
    >
      {card.image ? <Image source={{ uri: card.image }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {card.image ? <View style={styles.shade} /> : null}
      <View style={[styles.body, card.image ? styles.bodyOverPhoto : null]}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.title} numberOfLines={1}>
          {card.title}
        </Text>
        {/* Abajo, en una sola línea: el lugar y la acción (o el botón de reproducir). */}
        <View style={styles.footer}>
          {card.subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {card.subtitle}
            </Text>
          ) : null}
          {card.video_url ? (
            <View style={styles.play}>
              <Ionicons name="play" size={11} color="#fff" />
            </View>
          ) : card.event || card.article ? (
            <View style={styles.action}>
              <Text style={styles.actionText} numberOfLines={1}>
                {t(card.event ? 'explore.seeRegatta' : 'explore.readNews')}
              </Text>
              <Ionicons name="arrow-forward" size={12} color="#fff" />
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  newsLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs },
  newsText: { color: colors.text, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  card: {
    height: 66,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.35)',
    overflow: 'hidden',
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  // Oscurece la mitad izquierda para que el texto se lea sobre la foto.
  shade: { position: 'absolute', top: 0, bottom: 0, left: 0, right: '15%', backgroundColor: 'rgba(5,11,24,0.72)' },
  body: { paddingHorizontal: spacing.md, gap: 1 },
  // Sobre una foto, el texto queda en la parte oscurecida.
  bodyOverPhoto: { maxWidth: '82%' },
  label: { color: '#c9d6ee', fontSize: 10, fontWeight: '600' },
  title: { color: '#fff', fontFamily: fonts.heading, fontSize: 15, lineHeight: 18, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  subtitle: { flexShrink: 1, color: '#d5deef', fontSize: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  play: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 1,
  },
  action: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 3 },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' },
});
