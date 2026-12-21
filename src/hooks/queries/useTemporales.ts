"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { AdminApiError } from "@/hooks/queries/useAdmin";
import { maestrosFetch } from "@/hooks/queries/useMaestros";
import { maestrosKeys } from "@/schemas/maestros/maestros";
import {
  TEMPORALES_API,
  TemporalActivoResponseSchema,
  TemporalDetalleResponseSchema,
  TemporalEscrituraResponseSchema,
  TemporalesResponseSchema,
  temporalesKeys,
  type ActivarTemporalInput,
  type GuardarTemporalInput,
  type TemporalEscrituraResponse,
} from "@/schemas/maestros/temporales";
import { noecomKeys } from "@/schemas/noecom/noecom";
import { grtKeys } from "@/schemas/planificacion/grt";

const STALE_TIME = 60_000;

/** No reintenta errores 4xx (permiso, validación): solo fallas de red / 5xx, hasta 2 veces. */
function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof AdminApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/**
 * Tras guardar / activar / borrar un temporal cambian los grupos efectivos: se invalidan la lista de temporales,
 * el aviso de temporal activo, el resumen de maestros, todas las pantallas de No Ecom y las líneas de Planificar pedidos.
 */
function invalidarTrasTemporal(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: temporalesKeys.lista });
  void qc.invalidateQueries({ queryKey: temporalesKeys.activo });
  void qc.invalidateQueries({ queryKey: maestrosKeys.resumen });
  void qc.invalidateQueries({ queryKey: noecomKeys.todo });
  void qc.invalidateQueries({ queryKey: grtKeys.lineas() });
}

/* ---------------- Consultas ---------------- */

/** Lista de temporales + grupos del maestro base + clientes base (para el editor). Solo admin. */
export function useTemporales() {
  return useQuery({
    queryKey: temporalesKeys.lista,
    queryFn: ({ signal }) => maestrosFetch(TEMPORALES_API.base, TemporalesResponseSchema, { signal }),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Detalle (miembros) de un temporal. `id = null` → no consulta. */
export function useTemporalDetalle(id: string | null) {
  return useQuery({
    queryKey: temporalesKeys.detalle(id ?? ""),
    queryFn: ({ signal }) =>
      maestrosFetch(TEMPORALES_API.detalle(id ?? ""), TemporalDetalleResponseSchema, { signal }),
    enabled: id !== null,
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Temporal vigente (para el banner de No Ecom y Planificar pedidos). Cualquier lector de No Ecom. */
export function useTemporalActivo() {
  return useQuery({
    queryKey: temporalesKeys.activo,
    queryFn: ({ signal }) => maestrosFetch(TEMPORALES_API.activo, TemporalActivoResponseSchema, { signal }),
    staleTime: 60_000,
    retry: reintentar,
  });
}

/* ---------------- Mutaciones (solo admin) ---------------- */

function useEscrituraTemporal<TInput>(hacer: (input: TInput) => Promise<TemporalEscrituraResponse>) {
  const qc = useQueryClient();
  return useMutation<TemporalEscrituraResponse, Error, TInput>({
    mutationFn: hacer,
    retry: false,
    onSuccess: () => invalidarTrasTemporal(qc),
  });
}

/** Crea (sin id) o reemplaza (con id) nombre, hasta y todos los miembros. */
export function useGuardarTemporal() {
  return useEscrituraTemporal((input: GuardarTemporalInput) =>
    maestrosFetch(TEMPORALES_API.base, TemporalEscrituraResponseSchema, { method: "POST", body: input })
  );
}

/** Activa (desactiva el que estuviera activo) o desactiva. */
export function useActivarTemporal() {
  return useEscrituraTemporal((input: ActivarTemporalInput) =>
    maestrosFetch(TEMPORALES_API.base, TemporalEscrituraResponseSchema, { method: "PATCH", body: input })
  );
}

/** Borra un temporal (solo inactivos). */
export function useEliminarTemporal() {
  return useEscrituraTemporal((id: string) =>
    maestrosFetch(TEMPORALES_API.detalle(id), TemporalEscrituraResponseSchema, { method: "DELETE" })
  );
}
