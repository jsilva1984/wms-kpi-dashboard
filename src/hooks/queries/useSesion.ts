"use client";

import { useQuery } from "@tanstack/react-query";
import {
  SESION_ENDPOINT,
  SesionSchema,
  sesionQueryKey,
  type Sesion,
} from "@/schemas/auth/permisos";

async function fetchSesion(signal: AbortSignal): Promise<Sesion> {
  const res = await fetch(SESION_ENDPOINT, { signal, cache: "no-store" });
  if (res.status === 401) {
    // Sesión vencida o inexistente: volver al login conservando la ruta actual.
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    throw new Error("Sesión no válida");
  }
  if (!res.ok) {
    throw new Error(`La sesión respondió ${res.status}`);
  }
  return SesionSchema.parse(await res.json());
}

/** Sesión del usuario (marcas visibles + permisos). staleTime 60 s. */
export function useSesion() {
  return useQuery({
    queryKey: sesionQueryKey,
    queryFn: ({ signal }) => fetchSesion(signal),
    staleTime: 60_000,
    retry: false,
  });
}
