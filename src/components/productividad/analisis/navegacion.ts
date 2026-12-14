"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Pestaña activa del tablero de Productividad en la URL: `?vista=resumen|evolucion|…`
 * y, para Evolución, `&proceso=…` (proceso seleccionado).
 */

export const VISTAS = [
  ["resumen", "Resumen"],
  ["evolucion", "Evolución"],
  ["operarios", "Operarios"],
  ["estandares", "Estándares y dotación"],
  ["polivalencia", "Polivalencia"],
  ["datos", "Datos y método"],
] as const;

export type Vista = (typeof VISTAS)[number][0];

export function esVista(v: string | null): v is Vista {
  return VISTAS.some(([k]) => k === v);
}

export function useNavegacion() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const v = params.get("vista");
  const vista: Vista = esVista(v) ? v : "resumen";
  const proceso = params.get("proceso");

  const ir = useCallback(
    (destino: Vista, extra?: { proceso?: string | null }) => {
      const sp = new URLSearchParams(params.toString());
      sp.set("vista", destino);
      if (extra && "proceso" in extra) {
        if (extra.proceso) sp.set("proceso", extra.proceso);
        else sp.delete("proceso");
      }
      router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    },
    [params, router, pathname],
  );

  return { vista, proceso, ir };
}
