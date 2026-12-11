import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { colors } from '@/theme';

import { globeHtml } from './globeHtml';
import type { FromGlobe, GlobeProps, ToGlobe } from './types';
import { GLOBE_ASSETS } from './assets';
import { SATELLITE } from './satellite';
import { onGlobeZoom } from './zoom';

/** Planeta 3D en la web: la misma página de globe.gl, dentro de un iframe aislado (sin acceso a la app). */
export function Globe({ points, layers, selected, wind, home, focus, reset, view, field, frame, onTap, onCountry, style, accessibilityLabel }: GlobeProps) {
  const { i18n } = useTranslation();
  const iframe = useRef<HTMLIFrameElement | null>(null);
  // Sube cada vez que la página avisa que está lista (también después de recargarse): ahí se le manda todo.
  const [ready, setReady] = useState(0);
  // Cuánto hay que agrandar el iframe para que lo dibujado cubra su marco. Normalmente 1. En el modo celular de las
  // DevTools de Chrome/Brave, con una densidad de píxeles distinta de la de la pantalla, el navegador le da a la página
  // del planeta un tamaño más chico que el del iframe (ej. 343 px en uno de 392) y quedaba una franja vacía.
  const [stretch, setStretch] = useState({ w: 1, h: 1 });
  const html = useMemo(() => globeHtml({ background: colors.background, language: i18n.language, satellite: SATELLITE, assets: GLOBE_ASSETS }), [i18n.language]);
  const callbacks = useRef({ onTap, onCountry });
  useEffect(() => {
    callbacks.current = { onTap, onCountry };
  }, [onTap, onCountry]);

  function send(msg: ToGlobe) {
    iframe.current?.contentWindow?.postMessage({ target: 'msail-globe', msg }, '*');
  }

  // Solo se aceptan mensajes del iframe del planeta.
  useEffect(() => {
    function listen(event: MessageEvent) {
      if (event.source !== iframe.current?.contentWindow || event.data?.source !== 'msail-globe') return;
      const msg = event.data.msg as FromGlobe;
      if (msg.type === 'ready') setReady((n) => n + 1);
      else if (msg.type === 'tap') callbacks.current.onTap({ lat: msg.lat, lng: msg.lng, pointId: msg.pointId });
      else if (msg.type === 'country') callbacks.current.onCountry?.({ name: msg.name, iso: msg.iso });
      else if (msg.type === 'viewport') {
        // Se compara con el marco que contiene al iframe (el iframe es lo que se agranda).
        const rect = iframe.current?.parentElement?.getBoundingClientRect();
        if (!rect || msg.w < 1 || msg.h < 1) return;
        // Proporción entre el marco y lo que mide la página; solo se corrige si difiere más de un 2 %.
        const ratio = (box: number, inner: number) => {
          const r = box / inner;
          return Math.abs(r - 1) > 0.02 ? r : 1;
        };
        setStretch((current) => {
          const next = { w: Math.round(current.w * ratio(rect.width, msg.w) * 1000) / 1000, h: Math.round(current.h * ratio(rect.height, msg.h) * 1000) / 1000 };
          return next.w === current.w && next.h === current.h ? current : next;
        });
      }
    }
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  useEffect(() => {
    if (ready) send({ type: 'points', points, layers });
  }, [ready, points, layers]);

  useEffect(() => {
    if (!ready) return;
    send(selected ? { type: 'select', ...selected } : { type: 'clear' });
  }, [ready, selected]);

  useEffect(() => {
    if (ready) send({ type: 'wind', cells: wind });
  }, [ready, wind]);

  // El espacio libre va antes que la ubicación: así el centrado inicial ya usa el zoom correcto.
  const frameW = frame?.w ?? 0;
  const frameH = frame?.h ?? 0;
  const frameDx = Math.round(frame?.dx ?? 0);
  const frameDy = Math.round(frame?.dy ?? 0);
  const frameSize = Math.round(frame?.size ?? 0);
  useEffect(() => {
    if (ready && frameW > 0 && frameH > 0) send({ type: 'frame', w: frameW, h: frameH, dx: frameDx, dy: frameDy, ...(frameSize ? { size: frameSize } : {}) });
  }, [ready, frameW, frameH, frameDx, frameDy, frameSize]);

  useEffect(() => {
    if (ready && home) send({ type: 'home', lat: home.lat, lng: home.lng });
  }, [ready, home]);

  useEffect(() => {
    if (ready && focus) send({ type: 'fly', lat: focus.lat, lng: focus.lng, altitude: focus.altitude });
  }, [ready, focus]);

  // Modo de la vista (va después del efecto de frame: primero cambia el tamaño, después la cámara).
  const viewKey = view ? `${view.mode}:${view.lat ?? ''}:${view.lng ?? ''}:${view.altitude ?? ''}` : 'explore';
  useEffect(() => {
    if (!ready) return;
    const [mode, lat, lng, altitude] = viewKey.split(':');
    send({
      type: 'view',
      mode: mode as 'explore' | 'background' | 'place',
      ...(lat ? { lat: Number(lat), lng: Number(lng) } : {}),
      ...(altitude ? { altitude: Number(altitude) } : {}),
    });
  }, [ready, viewKey]);

  useEffect(() => {
    if (ready) send({ type: 'field', kind: field?.kind ?? 'wind', step: field?.step ?? 0.4, cells: field?.cells ?? null });
  }, [ready, field]);

  // Zoom pedido desde afuera (gestos sobre lo que está encima del planeta).
  useEffect(() => (ready ? onGlobeZoom((factor) => send({ type: 'zoom', factor })) : undefined), [ready]);

  useEffect(() => {
    if (ready && reset) send({ type: 'reset', lat: reset.lat, lng: reset.lng });
  }, [ready, reset]);

  // Normalmente los gestos sobre el planeta entran directo al iframe y esta página no los ve. Pero en la vista de
  // celular del navegador de la compu (el mouse imita un dedo), si hay algo de la app encima de una parte del planeta,
  // el navegador le da el arrastre a esta página con el iframe como destino y el planeta no se movía. Solo en ese
  // caso se le reenvía el gesto al planeta, que lo reproduce adentro.
  useEffect(() => {
    const el = iframe.current;
    if (!ready || !el) return undefined;
    let down = false;
    const at = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
      const rect = el.getBoundingClientRect();
      send({ type: 'pointer', phase, x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = true;
      // Así el resto del arrastre sigue llegando aunque pase por encima de otra cosa.
      el.setPointerCapture?.(e.pointerId);
      at(e, 'down');
    };
    const onMove = (e: PointerEvent) => {
      if (down) at(e, 'move');
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      at(e, 'up');
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [ready]);

  return (
    <View style={[style, { overflow: 'hidden' }]} accessibilityLabel={accessibilityLabel}>
      {createElement('iframe', {
        key: i18n.language,
        ref: iframe,
        srcDoc: html,
        title: accessibilityLabel,
        // allow-scripts sin allow-same-origin: el planeta no puede leer nada de la app.
        sandbox: 'allow-scripts',
        style: { border: 0, width: `${stretch.w * 100}%`, height: `${stretch.h * 100}%`, display: 'block', background: colors.background },
      })}
    </View>
  );
}
