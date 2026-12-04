import { useEffect, useMemo, useRef, useState, type ComponentType, type Ref } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { colors } from '@/theme';

import { seaMapHtml } from './seaMapHtml';
import { SEA_MAP_TILES } from './tiles';
import type { FromSeaMap, SeaMapProps, ToSeaMap } from './types';
import { useSeaMapSync } from './useSeaMapSync';

const WebViewView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

/** Mapa del agua en iOS y Android: la página de Leaflet dentro de un WebView. La versión web está en SeaMap.web.tsx. */
export function SeaMap(props: SeaMapProps) {
  const webview = useRef<WebView>(null);
  const [ready, setReady] = useState(0);
  const html = useMemo(() => seaMapHtml({ background: colors.background, tiles: SEA_MAP_TILES }), []);
  const onBoat = useRef(props.onBoat);
  useEffect(() => {
    onBoat.current = props.onBoat;
  }, [props.onBoat]);

  const send = (msg: ToSeaMap) => webview.current?.injectJavaScript(`window.msail && window.msail.receive(${JSON.stringify(msg)}); true;`);
  useSeaMapSync(ready, send, props);

  function onMessage(event: WebViewMessageEvent) {
    let msg: FromSeaMap;
    try {
      msg = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'ready') setReady((n) => n + 1);
    else if (msg.type === 'boat') onBoat.current?.(msg.id);
  }

  return (
    <View style={props.style} accessibilityLabel={props.accessibilityLabel}>
      <WebViewView
        ref={webview}
        source={{ html }}
        originWhitelist={['*']}
        onMessage={onMessage}
        style={{ flex: 1, backgroundColor: colors.background }}
        scrollEnabled={false}
        nestedScrollEnabled
        setSupportMultipleWindows={false}
      />
    </View>
  );
}
