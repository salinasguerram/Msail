import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { getEvents, type EventSummary } from '@/api/events';
import { className, useBoatClasses } from '@/api/useBoatClasses';
import { RegattaArt } from '@/components/HomeCards';
import { PremiumBadge, usePremiumLocked } from '@/components/Premium';
import type { FeedItem } from '@/components/TodayFeed';
import { colors, fonts, radius, spacing } from '@/theme';

const ROTATE_MS = 6000;
const MAX_ITEMS = 4;
/** «De la semana»: las que están en curso y las que empiezan en los próximos días. */
const SOON_DAYS = 10;
const REFRESH_MS = 10 * 60 * 1000;

/** Las regatas destacadas de la semana: primero las que se están corriendo; si no hay ninguna esta semana, las próximas. */
function useRegattasOfWeek() {
  const [items, setItems] = useState<{ events: EventSummary[]; thisWeek: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    const load = () =>
      Promise.all([getEvents({ when: 'live' }).catch(() => null), getEvents({ when: 'upcoming' }).catch(() => null)]).then(([live, upcoming]) => {
        if (!active) return;
        const limit = new Date(Date.now() + SOON_DAYS * 86_400_000).toISOString().slice(0, 10);
        const seen = new Set<string>();
        const all = [...(live?.results ?? []), ...(upcoming?.results ?? [])].filter((e) => !e.is_demo && !seen.has(e.slug) && seen.add(e.slug));
        const soon = all.filter((e) => e.status === 'live' || e.start_date <= limit);
        // Si no hay nada esta semana, las próximas (siempre hay algo para mostrar).
        setItems({ events: (soon.length ? soon : all).slice(0, MAX_ITEMS), thisWeek: soon.length > 0 });
      });
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return items;
}

type Slide = { key: string; kicker: string; live: boolean; title: string; subtitle: string; image: string | null; href: Href; isEvent?: boolean };

const NEWS_SLIDES = 2;

/**
 * Tarjeta grande del inicio (boceto de Miguel): «Regata de la semana», con la foto de la regata de fondo,
 * el nombre en grande, las clases y los puntitos para pasar de una a otra. Después de las regatas van las dos
 * noticias más nuevas (así las noticias siguen a mano desde el inicio). Toca y abre la regata o la noticia.
 */
export function RegattaOfWeek({ news }: { news?: FeedItem[] | null }) {
  const { t } = useTranslation();
  const classes = useBoatClasses();
  const regattas = useRegattasOfWeek();
  const [index, setIndex] = useState(0);
  // Sin Premium la regata se ve acá, pero su ficha completa es Premium: lleva la etiqueta.
  const locked = usePremiumLocked();

  const slides: Slide[] = [
    ...(regattas?.events ?? []).map((event) => {
      const live = event.status === 'live';
      const names = event.boat_classes.slice(0, 2).map((slug) => className(classes, slug));
      return {
        key: `event:${event.slug}`,
        kicker: live ? t('explore.live') : regattas?.thisWeek ? t('explore.regattaOfWeek') : t('explore.upcomingRegatta'),
        live,
        title: event.name,
        subtitle: [names.join(' · ') || event.city, live ? t('explore.weekLive') : t('explore.weekPreview')].filter(Boolean).join(' · '),
        image: event.cover,
        href: { pathname: '/events/[slug]', params: { slug: event.slug } } as Href,
        isEvent: true,
      };
    }),
    ...(news ?? [])
      .filter((item) => item.kind === 'news')
      .slice(0, NEWS_SLIDES)
      .map((item) => ({ key: item.key, kicker: t('explore.sailingNews'), live: false, title: item.title, subtitle: item.subtitle, image: item.image, href: item.href })),
  ];
  const count = slides.length;
  // Pasa sola cada 6 s; al tocar una flecha o un puntito, el tiempo vuelve a empezar.
  useEffect(() => {
    if (count < 2) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => clearInterval(timer);
  }, [count, index]);
  const slide = slides[index % Math.max(count, 1)];
  const go = (step: number) => setIndex((i) => (i + step + count) % count);
  if (!slide) return null;
  const isNews = slide.kicker === t('explore.sailingNews');

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${slide.kicker}: ${slide.title}`}
      onPress={() => router.push(slide.href)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
    >
      {slide.image ? (
        <Image source={{ uri: slide.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={StyleSheet.absoluteFill}>
          <RegattaArt />
        </View>
      )}
      {/* Velo de izquierda a derecha (en dos franjas) para que el texto se lea sobre la foto. */}
      <View style={styles.shadeLeft} />
      <View style={styles.shadeMid} />
      <View style={styles.body}>
        <View style={styles.kickerRow}>
          <Text style={[styles.kicker, slide.live && { color: '#ff8a8f' }]} numberOfLines={1}>
            {slide.kicker.toUpperCase()}
          </Text>
          {locked && slide.isEvent ? <PremiumBadge locked /> : null}
        </View>
        <Text style={[styles.title, isNews && styles.newsTitle]} numberOfLines={2}>
          {slide.title}
        </Text>
        {slide.subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {slide.subtitle}
          </Text>
        ) : null}
        {count > 1 ? (
          <View style={styles.dots}>
            {slides.map((item, i) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                hitSlop={6}
                onPress={() => setIndex(i)}
                style={[styles.dot, i === index % count && styles.dotActive]}
              />
            ))}
          </View>
        ) : null}
      </View>
      {/* Flechas para pasar a la anterior o a la siguiente sin abrirla. */}
      {count > 1 ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('explore.previousSlide')}
            hitSlop={6}
            onPress={() => go(-1)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.arrow, styles.arrowLeft, (pressed || hovered) && styles.arrowActive]}
          >
            <Ionicons name="chevron-back" size={20} color="#fff" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('explore.nextSlide')}
            hitSlop={6}
            onPress={() => go(1)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.arrow, styles.arrowRight, (pressed || hovered) && styles.arrowActive]}
          >
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Pressable>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 96,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(120,160,230,0.35)',
    overflow: 'hidden',
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  shadeLeft: { position: 'absolute', top: 0, bottom: 0, left: 0, right: '45%', backgroundColor: 'rgba(5,11,24,0.78)' },
  shadeMid: { position: 'absolute', top: 0, bottom: 0, left: '55%', right: '20%', backgroundColor: 'rgba(5,11,24,0.4)' },
  // Lugar a los costados para las flechas.
  body: { flex: 1, paddingLeft: 44, paddingRight: 48, gap: 2 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  kicker: { flexShrink: 1, color: '#c9d6ee', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  title: { color: '#fff', fontFamily: fonts.heading, fontSize: 16, textTransform: 'uppercase', letterSpacing: 0.3, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  newsTitle: { fontSize: 15, textTransform: 'none', letterSpacing: 0 },
  subtitle: { color: '#d5deef', fontSize: 12 },
  dots: { flexDirection: 'row', gap: 5, marginTop: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { width: 16, backgroundColor: colors.primary },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -16,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5,11,24,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  arrowLeft: { left: 6 },
  arrowRight: { right: 6 },
  arrowActive: { backgroundColor: 'rgba(47,140,255,0.85)' },
});
