"use client";

import { useSyncExternalStore } from "react";

const sinSuscripcion = () => () => {};

/**
 * `false` en el server y mientras el componente hidrata; `true` después.
 *
 * React usa `getServerSnapshot` en cada componente que hidrata, también en los
 * boundaries de `<Suspense>` que hidratan más tarde (streaming / PPR). Sirve para
 * que un componente renderice al hidratar exactamente lo que renderizó el server,
 * aunque en el cliente ya haya datos (caché de TanStack Query, etc.).
 */
export function useHidratado(): boolean {
  return useSyncExternalStore(
    sinSuscripcion,
    () => true,
    () => false,
  );
}
