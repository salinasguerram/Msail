import { createContext, useCallback, useContext, useRef, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { spacing } from '@/theme';

type Props = {
  children: ReactNode;
  scroll?: boolean;
  /** Bordes con margen seguro. Las pantallas con header o tabs no necesitan el de arriba/abajo. */
  edges?: Edge[];
  /** Estilos extra del contenedor del contenido (ej. `flexGrow: 1` para ocupar toda la altura). */
  contentStyle?: ViewStyle;
};

/**
 * Dónde termina, en la ventana, la parte visible de la pantalla (arriba de la barra de pestañas).
 * Lo usa el bloqueo de Premium para llegar justo hasta abajo.
 */
const ScreenBottomContext = createContext<() => Promise<number | null>>(async () => null);
export const useScreenBottom = () => useContext(ScreenBottomContext);

/** Lleva el scroll de la pantalla hasta un elemento (ej. el índice A–Z de las clases en Eventos). */
export type ViewHandle = ComponentRef<typeof View>;
const ScreenScrollContext = createContext<(target: ViewHandle | null) => void>(() => {});
export const useScrollToView = () => useContext(ScreenScrollContext);

export function Screen({ children, scroll = true, edges = ['left', 'right'], contentStyle }: Props) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const scrollToView = useCallback((target: ViewHandle | null) => {
    if (!target || !frame.current) return;
    target.measureInWindow((_x, targetY) => {
      frame.current?.measureInWindow((_fx, frameY) => {
        scroller.current?.scrollTo({ y: Math.max(0, offset.current + targetY - frameY - spacing.sm), animated: true });
      });
    });
  }, []);
  const getBottom = useCallback(
    () =>
      new Promise<number | null>((resolve) => {
        if (!frame.current) return resolve(null);
        frame.current.measureInWindow((_x, y, _w, h) => resolve(h ? y + h : null));
      }),
    [],
  );

  const content = scroll ? (
    <ScrollView
      ref={scroller}
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      onScroll={(e) => {
        offset.current = e.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={64}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.fill, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.fill} edges={edges}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View ref={frame} style={styles.fill} collapsable={false}>
          <ScreenBottomContext.Provider value={getBottom}>
            <ScreenScrollContext.Provider value={scrollToView}>{content}</ScreenScrollContext.Provider>
          </ScreenBottomContext.Provider>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Transparente: detrás se ve el planeta de fondo (components/explore/PlanetLayer).
  fill: { flex: 1, backgroundColor: 'transparent' },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
});
