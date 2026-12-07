/**
 * La lista de regatas de la pestaña Eventos: pide la primera página cada vez que cambian los filtros y suma las
 * siguientes con «Cargar más».
 *
 * Cada respuesta (o error) queda guardada junto con los filtros que la pidieron: así se sabe si lo que hay en pantalla
 * es de la búsqueda actual o si todavía se está cargando, sin tener que marcar «cargando» a mano en cada cambio.
 * Para reintentar alcanza con pasar una copia de los mismos filtros (`{ ...filters }`).
 */

import { useEffect, useState } from 'react';

import { getEvents, type EventFilters, type EventSummary } from '@/api/events';

type Loaded = { filters: EventFilters; events: EventSummary[]; count: number; next: number | null };
type Failed = { filters: EventFilters; error: unknown };

/** `enabled` en falso no pide nada (por ejemplo, «Siguiendo» sin sesión). */
export function useEventList(filters: EventFilters, enabled = true) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    getEvents(filters)
      .then((page) => {
        if (active) setLoaded({ filters, events: page.results, count: page.count, next: page.next ? 2 : null });
      })
      .catch((error) => {
        if (active) setFailed({ filters, error });
      });
    return () => {
      active = false;
    };
  }, [filters, enabled]);

  const current = loaded?.filters === filters ? loaded : null;
  const error = failed?.filters === filters ? failed.error : null;

  /** Suma la página siguiente a la lista actual. */
  async function loadMore() {
    const page = current?.next;
    if (!page) return;
    setLoadingMore(true);
    try {
      const more = await getEvents(filters, page);
      setLoaded((l) =>
        l && l.filters === filters ? { ...l, events: [...l.events, ...more.results], next: more.next ? page + 1 : null } : l,
      );
    } catch (e) {
      setFailed({ filters, error: e });
    } finally {
      setLoadingMore(false);
    }
  }

  return {
    // Mientras carga una búsqueda nueva se siguen usando los eventos anteriores (el planeta no salta a ningún lado).
    events: (current ?? loaded)?.events ?? [],
    count: current?.count ?? 0,
    nextPage: current?.next ?? null,
    loading: !current && !error,
    loadingMore,
    error,
    loadMore,
  };
}
