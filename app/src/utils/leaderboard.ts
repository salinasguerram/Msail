/**
 * Clasificación en vivo de una carrera con el GPS de cada barco (como YB Races): quién va adelante en cada momento.
 *
 * No hace falta cargar las marcas del recorrido: se toma como recorrido el del primer barco en llegar y, para cada
 * barco, se busca por dónde de ese recorrido va (avanzando siempre, para no confundir una vuelta con la otra en una
 * barlovento-sotavento). Lo que le falta para llegar sale de ahí.
 */

/** [segundos UNIX, latitud, longitud] */
export type TrackPoint = [number, number, number];
export type RankedBoat = { id: number; points: TrackPoint[] };

export type Course = {
  /** Millas navegadas del recorrido de referencia hasta cada punto suyo. */
  total: number;
  /** Barcos que llegaron a la llegada (los demás abandonaron al terminar su GPS). */
  finishers: Set<number>;
  /** Por cada barco: en qué milla del recorrido estaba en cada uno de sus puntos. */
  progress: Map<number, number[]>;
};

export type Standing = {
  id: number;
  rank: number;
  finished: boolean;
  /** Abandonó: su GPS terminó lejos de la llegada. */
  out: boolean;
  /** Millas que le faltan para llegar. */
  dtf: number;
  /** Millas detrás del primero (0 para el que va primero). */
  behind: number;
  /** Segundos detrás del ganador, cuando ya llegó. */
  finishGap: number | null;
  /** Nudos en los últimos 30 s. */
  speed: number;
};

/** Cerca de la llegada: a esta distancia del final del recorrido de referencia se cuenta como llegado. */
const FINISH_NM = 0.3;
/** Cuántos puntos hacia adelante del recorrido de referencia se buscan por cada punto del barco. */
const WINDOW = 120;

/** Millas náuticas entre dos puntos (plano: alcanza para tramos cortos). */
export function nm(la1: number, lo1: number, la2: number, lo2: number) {
  return Math.hypot((la2 - la1) * 60, (lo2 - lo1) * 60 * Math.cos((la1 * Math.PI) / 180));
}

/** Último índice con tiempo <= t (búsqueda binaria). */
export function indexAt(points: TrackPoint[], t: number) {
  let lo = 0;
  let hi = points.length - 1;
  if (t <= points[0][0]) return 0;
  if (t >= points[hi][0]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Velocidad en nudos en los últimos 30 s antes de t. */
export function speedAt(points: TrackPoint[], t: number) {
  const i = indexAt(points, t);
  const j = indexAt(points, t - 30);
  if (i === j) return 0;
  let dist = 0;
  for (let k = j; k < i; k++) dist += nm(points[k][1], points[k][2], points[k + 1][1], points[k + 1][2]);
  const hours = (points[i][0] - points[j][0]) / 3600;
  return hours > 0 ? dist / hours : 0;
}

/** Arma el recorrido de referencia y dónde estaba cada barco en cada punto. */
export function buildCourse(boats: RankedBoat[]): Course | null {
  const valid = boats.filter((b) => b.points.length > 1);
  if (!valid.length) return null;

  // La llegada: donde terminan más barcos juntos. El de referencia es el primero que llegó ahí.
  const last = (b: RankedBoat) => b.points[b.points.length - 1];
  const near = (a: RankedBoat, b: RankedBoat) => nm(last(a)[1], last(a)[2], last(b)[1], last(b)[2]) < FINISH_NM;
  const cluster = valid
    .map((a) => valid.filter((b) => near(a, b)))
    .sort((a, b) => b.length - a.length)[0];
  const ref = [...cluster].sort((a, b) => last(a)[0] - last(b)[0])[0].points;

  const cum = [0];
  for (let k = 1; k < ref.length; k++) cum.push(cum[k - 1] + nm(ref[k - 1][1], ref[k - 1][2], ref[k][1], ref[k][2]));
  const total = cum[cum.length - 1];

  const progress = new Map<number, number[]>();
  valid.forEach((boat) => {
    let j = 0;
    progress.set(
      boat.id,
      boat.points.map(([, lat, lng]) => {
        let best = j;
        let bestDist = Infinity;
        for (let k = Math.max(0, j - 10); k < Math.min(ref.length, j + WINDOW); k++) {
          const d = nm(lat, lng, ref[k][1], ref[k][2]);
          if (d < bestDist) {
            bestDist = d;
            best = k;
          }
        }
        j = Math.max(j, best);
        return cum[best];
      }),
    );
  });

  const finishers = new Set(cluster.map((b) => b.id));
  return { total, finishers, progress };
}

/** Clasificación en el momento t: primero los que llegaron (por hora), después los que menos les falta. */
export function standingsAt(course: Course, boats: RankedBoat[], t: number): Standing[] {
  const rows = boats
    .filter((b) => course.progress.has(b.id))
    .map((boat) => {
      const pts = boat.points;
      const prog = course.progress.get(boat.id)!;
      const end = pts[pts.length - 1][0];
      const finished = course.finishers.has(boat.id) && t >= end;
      const out = !course.finishers.has(boat.id) && t >= end;
      const i = indexAt(pts, t);
      const j = Math.min(i + 1, pts.length - 1);
      const span = pts[j][0] - pts[i][0];
      const f = span > 0 ? Math.min(1, Math.max(0, (t - pts[i][0]) / span)) : 0;
      const done = finished ? course.total : prog[i] + (prog[j] - prog[i]) * f;
      return { id: boat.id, end, finished, out, dtf: Math.max(0, course.total - done), speed: finished || out ? 0 : speedAt(pts, t) };
    })
    .sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.end - b.end;
      if (a.out !== b.out) return a.out ? 1 : -1;
      return a.dtf - b.dtf;
    });

  const winner = rows.find((r) => r.finished)?.end ?? null;
  const leaderDtf = rows[0]?.dtf ?? 0;
  return rows.map((r, index) => ({
    id: r.id,
    rank: index + 1,
    finished: r.finished,
    out: r.out,
    dtf: r.dtf,
    behind: Math.max(0, r.dtf - leaderDtf),
    finishGap: r.finished && winner !== null ? r.end - winner : null,
    speed: r.speed,
  }));
}
