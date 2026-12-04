import { useEffect } from 'react';

import type { SeaMapProps, ToSeaMap } from './types';

/** Manda al mapa lo que cambió (vista, modo, viento, flota y barco elegido), cuando la página está lista. */
export function useSeaMapSync(ready: number, send: (msg: ToSeaMap) => void, { center, zoom = 11, mode, wind, boats, focusBoat }: SeaMapProps) {
  useEffect(() => {
    if (ready) send({ type: 'view', lat: center.lat, lng: center.lng, zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, center.lat, center.lng, zoom]);
  useEffect(() => {
    if (ready) send({ type: 'mode', mode });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode]);
  useEffect(() => {
    if (ready) send({ type: 'wind', cells: wind });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, wind]);
  useEffect(() => {
    if (ready) send({ type: 'fleet', boats });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, boats]);
  useEffect(() => {
    if (ready) send({ type: 'focusBoat', id: focusBoat });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focusBoat]);
}
