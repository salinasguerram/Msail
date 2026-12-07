/**
 * Datos de la pestaña Ranking: las opciones de la temporada (clases, divisiones, países, reglas) y la tabla de la
 * clase elegida. Cada tabla queda guardada con la combinación que la pidió, así no se muestra una tabla vieja
 * mientras llega la nueva.
 */

import { useEffect, useState } from 'react';

import { getRanking, getRankingOptions, type Division, type RankingEntry, type RankingOptions } from '@/api/ranking';

type Query = { season: number; boatClass: string; division: Division; country: string | null };

/** Opciones de la temporada (null = la actual, la que diga el servidor). `retry` vuelve a pedirlas tras un error. */
export function useRankingOptions(season: number | null) {
  const [options, setOptions] = useState<RankingOptions | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getRankingOptions(season ?? undefined)
      .then((data) => {
        if (!active) return;
        setOptions(data);
        setError(null);
      })
      .catch((e) => active && setError(e));
    return () => {
      active = false;
    };
  }, [season, attempt]);

  return { options, error, retry: () => setAttempt((n) => n + 1) };
}

/**
 * La tabla de una clase, división y país. `entries` es null mientras carga (o si todavía no se eligió una clase);
 * `failed` avisa si no se pudo pedir, y `retry` lo vuelve a intentar.
 */
export function useRankingTable({ season, boatClass, division, country }: Partial<Query>) {
  const [table, setTable] = useState<{ key: string; entries: RankingEntry[] | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = season && boatClass && division ? `${season}|${boatClass}|${division}|${country ?? ''}|${attempt}` : null;

  useEffect(() => {
    if (!key || !season || !boatClass || !division) return undefined;
    let active = true;
    getRanking({ season, boatClass, division, country: country ?? null })
      .then((data) => active && setTable({ key, entries: data.entries }))
      .catch(() => active && setTable({ key, entries: null }));
    return () => {
      active = false;
    };
  }, [key, season, boatClass, division, country]);

  const current = table?.key === key ? table : null;
  return { entries: current?.entries ?? null, failed: !!current && !current.entries, retry: () => setAttempt((n) => n + 1) };
}
