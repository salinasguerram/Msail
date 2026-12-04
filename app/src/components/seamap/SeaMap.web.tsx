import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { colors } from '@/theme';

import { seaMapHtml } from './seaMapHtml';
import { SEA_MAP_TILES } from './tiles';
import type { FromSeaMap, SeaMapProps, ToSeaMap } from './types';
import { useSeaMapSync } from './useSeaMapSync';

/** Mapa del agua en la web: la página de Leaflet en un iframe aislado. La versión del celular está en SeaMap.tsx. */
export function SeaMap(props: SeaMapProps) {
  const iframe = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(0);
  const html = useMemo(() => seaMapHtml({ background: colors.background, tiles: SEA_MAP_TILES }), []);
  const onBoat = useRef(props.onBoat);
  useEffect(() => {
    onBoat.current = props.onBoat;
  }, [props.onBoat]);

  const send = (msg: ToSeaMap) => iframe.current?.contentWindow?.postMessage({ target: 'msail-seamap', msg }, '*');

  useEffect(() => {
    function listen(event: MessageEvent) {
      if (event.source !== iframe.current?.contentWindow || event.data?.source !== 'msail-seamap') return;
      const msg = event.data.msg as FromSeaMap;
      if (msg.type === 'ready') setReady((n) => n + 1);
      else if (msg.type === 'boat') onBoat.current?.(msg.id);
    }
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  useSeaMapSync(ready, send, props);

  return (
    <View style={props.style} accessibilityLabel={props.accessibilityLabel}>
      {createElement('iframe', {
        ref: iframe,
        srcDoc: html,
        title: props.accessibilityLabel,
        // Igual que el planeta: puede correr su código pero no leer nada de la app.
        sandbox: 'allow-scripts',
        style: { border: 0, width: '100%', height: '100%', display: 'block', background: colors.background },
      })}
    </View>
  );
}
