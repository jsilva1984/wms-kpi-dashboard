"use client";

import { useQuery } from "@tanstack/react-query";
import { useHidratado } from "@/hooks/useHidratado";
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

/** Subconjunto de `UseQueryResult` que usan los componentes (unión discriminada). */
export type SesionQuery =
  | { data: undefined; isPending: true; isError: false }
  | { data: Sesion | undefined; isPending: false; isError: true }
  | { data: Sesion; isPending: false; isError: false };

/** Lo que ve el server (sin caché de queries): sesión todavía pendiente. */
const SESION_PENDIENTE: SesionQuery = { data: undefined, isPending: true, isError: false };

/**
 * Sesión del usuario (marcas visibles + permisos). staleTime 60 s.
 *
 * Mientras el componente hidrata devuelve "pendiente", igual que en el server:
 * Header, Sidebar y el contenido de cada página hidratan en boundaries de
 * `<Suspense>` distintos, y si la query ya resolvió cuando hidrata uno de ellos,
 * TanStack devolvería la caché y el HTML no coincidiría (React #418).
 */
export function useSesion(): SesionQuery {
  const hidratado = useHidratado();
  const query = useQuery({
    queryKey: sesionQueryKey,
    queryFn: ({ signal }) => fetchSesion(signal),
    staleTime: 60_000,
    retry: false,
  });
  if (!hidratado || query.isPending) return SESION_PENDIENTE;
  // Un refetch fallido conserva la sesión anterior, como `UseQueryResult`.
  if (query.isError) return { data: query.data, isPending: false, isError: true };
  return { data: query.data, isPending: false, isError: false };
}
