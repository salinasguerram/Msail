/**
 * Las tres secciones de arriba del inicio (Navegación · Sailor Chat · Ofertas) y lo que va a incluir cada una.
 *
 * Todavía no tienen contenido: su página cuenta qué trae cada una (marcado «Próximamente») y, si es de pago, qué
 * incluye MSAIL Premium y cómo suscribirse. Para cambiar qué es de pago o sumar algo, se edita esta lista; los textos
 * están en i18n (hubs.<sección>…) y acá se guarda la clave de cada uno.
 */

import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ParseKeys } from 'i18next';
import type { ComponentProps } from 'react';

type Icon = ComponentProps<typeof Ionicons>['name'];
/** Clave de un texto de la app (se controla que exista en los idiomas). */
type TextKey = ParseKeys;

export type HubKey = 'navigation' | 'sailor-chat' | 'offers' | 'publish-service';

export type Hub = {
  key: HubKey;
  icon: Icon;
  title: TextKey;
  intro: TextKey;
  /** Se usa con MSAIL Premium. */
  premium: boolean;
  /** Va en los accesos de arriba del inicio (Publicar servicio se abre desde Servicios). */
  inHome: boolean;
  /** Lo que va a incluir. */
  items: { key: string; icon: Icon; title: TextKey; text: TextKey }[];
};

export const HUBS: Hub[] = [
  {
    key: 'navigation',
    title: 'hubs.navigation.title',
    intro: 'hubs.navigation.intro',
    icon: 'navigate-outline',
    premium: true,
    inHome: true,
    items: [
      { key: 'instruments', icon: 'speedometer-outline', title: 'hubs.navigation.items.instruments.title', text: 'hubs.navigation.items.instruments.text' },
      { key: 'traffic', icon: 'boat-outline', title: 'hubs.navigation.items.traffic.title', text: 'hubs.navigation.items.traffic.text' },
      { key: 'tracking', icon: 'locate-outline', title: 'hubs.navigation.items.tracking.title', text: 'hubs.navigation.items.tracking.text' },
    ],
  },
  {
    key: 'sailor-chat',
    title: 'hubs.sailorChat.title',
    intro: 'hubs.sailorChat.intro',
    icon: 'chatbubbles-outline',
    premium: true,
    inHome: true,
    items: [
      { key: 'live', icon: 'radio-outline', title: 'hubs.sailorChat.items.live.title', text: 'hubs.sailorChat.items.live.text' },
      { key: 'podcasts', icon: 'mic-outline', title: 'hubs.sailorChat.items.podcasts.title', text: 'hubs.sailorChat.items.podcasts.text' },
      { key: 'videos', icon: 'play-circle-outline', title: 'hubs.sailorChat.items.videos.title', text: 'hubs.sailorChat.items.videos.text' },
      { key: 'tips', icon: 'bulb-outline', title: 'hubs.sailorChat.items.tips.title', text: 'hubs.sailorChat.items.tips.text' },
    ],
  },
  {
    key: 'offers',
    title: 'hubs.offers.title',
    intro: 'hubs.offers.intro',
    icon: 'pricetags-outline',
    premium: false,
    inHome: true,
    items: [
      { key: 'jobs', icon: 'briefcase-outline', title: 'hubs.offers.items.jobs.title', text: 'hubs.offers.items.jobs.text' },
      { key: 'boats', icon: 'boat-outline', title: 'hubs.offers.items.boats.title', text: 'hubs.offers.items.boats.text' },
      { key: 'outings', icon: 'sunny-outline', title: 'hubs.offers.items.outings.title', text: 'hubs.offers.items.outings.text' },
      { key: 'projects', icon: 'construct-outline', title: 'hubs.offers.items.projects.title', text: 'hubs.offers.items.projects.text' },
    ],
  },
  {
    key: 'publish-service',
    title: 'hubs.publishService.title',
    intro: 'hubs.publishService.intro',
    icon: 'add-circle-outline',
    premium: false,
    inHome: false,
    items: [
      { key: 'profile', icon: 'id-card-outline', title: 'hubs.publishService.items.profile.title', text: 'hubs.publishService.items.profile.text' },
      { key: 'quotes', icon: 'chatbox-ellipses-outline', title: 'hubs.publishService.items.quotes.title', text: 'hubs.publishService.items.quotes.text' },
      { key: 'map', icon: 'map-outline', title: 'hubs.publishService.items.map.title', text: 'hubs.publishService.items.map.text' },
    ],
  },
];

export const HOME_HUBS = HUBS.filter((hub) => hub.inHome);

export const hubByKey = (key: string | undefined) => HUBS.find((hub) => hub.key === key) ?? null;
