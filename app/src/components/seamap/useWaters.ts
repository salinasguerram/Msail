/**
 * Los datos de «En el agua» (components/seamap/EventWaters): el viento de la zona y la flota. Cada uno se pide recién
 * cuando se abre su pestaña.
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getEventFleet, getRaceTrack, setFleetEntry, type EventDetail, type EventFleet, type RaceTrack } from '@/api/events';
import { getArea, type AreaForecast } from '@/api/weather';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/auth/errors';
import { useDialogs } from '@/components/Dialogs';
import { bearing, shortDistanceNm } from '@/utils/geo';

import type { SeaMapBoat, SeaMapWindCell } from './types';

/** Horas del viento que se pueden elegir: ahora y cada 3 horas (como el boceto: Ahora · 12:00 · 15:00 · 18:00). */
const WIND_STEPS = [0, 3, 6, 9];
const PLAY_MS = 1600;
/** Con la regata en curso, la flota de MSAIL se actualiza cada 5 minutos (lo mismo que tarda en cambiar la posición AIS). */
const FLEET_REFRESH_MS = 5 * 60 * 1000;
/** Segundos hacia atrás con los que se calcula la velocidad y el rumbo de cada barco. */
const SPEED_WINDOW_S = 60;

/** Hora del pronóstico (viene en UTC, con o sin «Z» o «+00:00») a milisegundos. */
function parseTime(time: string) {
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(time) ? time : `${time}Z`);
}

/** Último tramo del recorrido de cada barco: posición, rumbo y velocidad (nudos, en los últimos ~60 s). */
function toBoats(track: RaceTrack): SeaMapBoat[] {
  return track.boats.map((boat) => {
    const points = boat.points;
    const last = points[points.length - 1];
    let speed: number | null = null;
    let cog: number | null = null;
    if (points.length > 1) {
      let k = points.length - 2;
      while (k > 0 && last[0] - points[k][0] < SPEED_WINDOW_S) k--;
      const from = points[k];
      const hours = (last[0] - from[0]) / 3600;
      speed = hours > 0 ? shortDistanceNm(from[1], from[2], last[1], last[2]) / hours : null;
      cog = bearing(from[1], from[2], last[1], last[2]);
    }
    return {
      id: boat.id,
      name: boat.boat_name || boat.sail_number,
      color: boat.color,
      track: points.map(([, lat, lng]) => [lat, lng] as [number, number]),
      pos: last ? [last[1], last[2]] : null,
      cog,
      speed,
    };
  });
}

/**
 * Viento de la zona de la regata: el pronóstico de la grilla alrededor de la sede, las horas que se pueden elegir
 * (ahora, +3, +6 y +9 h) y la reproducción automática.
 */
export function useAreaWind(slug: string, enabled: boolean) {
  const [area, setArea] = useState<AreaForecast | null>(null);
  // Cuándo llegó el pronóstico: de ahí sale la columna de «ahora».
  const [areaAt, setAreaAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!enabled || area || failed) return undefined;
    let active = true;
    getArea(`event:${slug}`)
      .then((data) => {
        if (!active) return;
        setArea(data);
        setAreaAt(Date.now());
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [enabled, area, failed, slug]);

  // Columnas del pronóstico más cercanas a ahora, +3, +6 y +9 h (el pronóstico puede venir cada 1 o cada 3 horas).
  const hours = useMemo(() => {
    if (!area || !area.times.length) return [];
    const stamps = area.times.map(parseTime);
    const picked: number[] = [];
    WIND_STEPS.forEach((offset) => {
      const target = areaAt + offset * 3_600_000;
      let best = 0;
      stamps.forEach((stamp, i) => {
        if (Math.abs(stamp - target) < Math.abs(stamps[best] - target)) best = i;
      });
      if (!picked.includes(best)) picked.push(best);
    });
    return picked;
  }, [area, areaAt]);

  const column = hours[Math.min(step, Math.max(hours.length - 1, 0))] ?? 0;
  const cells: SeaMapWindCell[] | null = useMemo(
    () => (area ? area.points.map((p) => ({ lat: p.lat, lng: p.lng, speed: p.wind[column] ?? null, direction: p.wind_dir[column] ?? null })) : null),
    [area, column],
  );

  useEffect(() => {
    if (!playing || hours.length < 2) return undefined;
    const timer = setInterval(() => setStep((s) => (s + 1) % hours.length), PLAY_MS);
    return () => clearInterval(timer);
  }, [playing, hours.length]);

  /** «15:00»: hora local de la sede de una columna del pronóstico. */
  const hourLabel = (index: number) => {
    if (!area) return '';
    const local = new Date(parseTime(area.times[index]) + area.utc_offset_seconds * 1000);
    return `${String(local.getUTCHours()).padStart(2, '0')}:00`;
  };

  return {
    area,
    failed,
    cells,
    hours,
    step,
    playing,
    hourLabel,
    togglePlay: () => setPlaying((p) => !p),
    /** Elegir una hora a mano frena la reproducción. */
    pick: (i: number) => {
      setPlaying(false);
      setStep(i);
    },
  };
}

/**
 * Flota de la regata. El track oficial de la carrera (GPX) tiene prioridad; si no hay, los barcos de MSAIL anotados
 * (por sus dueños o en los resultados) con su posición AIS, que se actualiza sola con la regata en curso.
 */
export function useWatersFleet(event: EventDetail, enabled: boolean) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { notify } = useDialogs();
  const [race, setRace] = useState<RaceTrack | null>(null);
  const [fleet, setFleet] = useState<EventFleet | null>(null);
  const [entering, setEntering] = useState<number | null>(null);
  const firstTrack = event.tracks?.[0]?.id ?? null;

  useEffect(() => {
    if (!enabled || race || firstTrack === null) return undefined;
    let active = true;
    getRaceTrack(firstTrack)
      .then((data) => active && setRace(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, race, firstTrack]);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const load = () =>
      getEventFleet(event.slug)
        .then((data) => active && setFleet(data))
        .catch(() => {});
    load();
    const timer = event.status === 'live' ? setInterval(load, FLEET_REFRESH_MS) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [enabled, event.slug, event.status, user?.id]);

  /** Anota (o saca) uno de mis barcos en la regata. */
  async function toggleEntry(boat: number, entered: boolean) {
    setEntering(boat);
    try {
      setFleet(await setFleetEntry(event.slug, boat, entered));
      notify(t(entered ? 'waters.entered' : 'waters.left'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setEntering(null);
    }
  }

  const msailBoats = useMemo<SeaMapBoat[]>(
    () =>
      (fleet?.boats ?? [])
        .filter((b) => b.pos)
        .map((b) => ({ id: b.id, name: b.name || b.sail_number, color: b.color, track: b.track, pos: b.pos, cog: b.cog, speed: b.speed })),
    [fleet],
  );
  const boats = useMemo(() => (race ? toBoats(race) : msailBoats), [race, msailBoats]);

  // Por qué no hay barcos de MSAIL en el mapa (null = no hace falta aclarar nada).
  const notice = !fleet?.boats.length
    ? null
    : fleet.status === 'upcoming'
      ? t('waters.fleetUpcoming', { count: fleet.boats.length })
      : msailBoats.length === 0
        ? t('waters.fleetNoPositions')
        : null;

  return {
    race,
    fleet,
    boats,
    msailBoats,
    /** Sin track oficial se muestran los barcos de MSAIL (y se pueden anotar los míos). */
    usesMsail: firstTrack === null,
    notice,
    entering,
    toggleEntry,
  };
}
