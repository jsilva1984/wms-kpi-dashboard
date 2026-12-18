"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { AdminApiError } from "@/hooks/queries/useAdmin";
import { invalidarTrasEscritura, maestrosFetch } from "@/hooks/queries/useMaestros";
import {
  AsignarLoteResponseSchema,
  MAESTROS_LOTE_API,
  QuitarAsignacionesLoteResponseSchema,
  RemaLoteResponseSchema,
  type AsignarLoteBodySchema,
  type AsignarLoteResponse,
  type AsignarLoteResultado,
  type QuitarAsignacionesLoteBody,
  type RemaLoteBodySchema,
  type RemaLoteResponse,
} from "@/schemas/maestros/lote";
import { maestrosKeys } from "@/schemas/maestros/maestros";

export type QuitarAsignacionesLoteResponse = z.infer<typeof QuitarAsignacionesLoteResponseSchema>;

/** Cuerpos tal como los arma la pantalla (antes de defaults / transforms de Zod). */
export type RemaLoteEntrada = z.input<typeof RemaLoteBodySchema>;
export type AsignarLoteEntrada = z.input<typeof AsignarLoteBodySchema>;

/* ---------------- REMA en lote ---------------- */

/** Marca como REMA los pedidos pegados; los que ya estaban se informan (`yaEstaban`). Recalcula derivados. */
export function useRemaLote() {
  const qc = useQueryClient();
  return useMutation<RemaLoteResponse, AdminApiError, RemaLoteEntrada>({
    mutationFn: (body) =>
      maestrosFetch(MAESTROS_LOTE_API.rema, RemaLoteResponseSchema, { method: "POST", body }),
    retry: false,
    onSuccess: () => invalidarTrasEscritura(qc),
  });
}

/* ---------------- Asignar a grupo en lote ---------------- */

/**
 * Simulación en vivo (POST con `simular: true`, NO escribe). La pantalla le pasa los valores ya con debounce;
 * `null` = no simular (falta grupo o la lista no es válida).
 */
export function useSimularAsignacionLote(entrada: { grupoId: string; pedidos: readonly string[] } | null) {
  return useQuery<AsignarLoteResultado, AdminApiError>({
    queryKey: [...maestrosKeys.resumen, "asignaciones-lote", "simular", entrada?.grupoId ?? "", entrada?.pedidos.join("\n") ?? ""],
    queryFn: ({ signal }) =>
      maestrosFetch(MAESTROS_LOTE_API.asignaciones, AsignarLoteResponseSchema, {
        method: "POST",
        body: { grupoId: entrada?.grupoId, pedidos: entrada?.pedidos, simular: true, reasignar: false },
        signal,
      }).then((r) => r.resultado),
    enabled: entrada !== null,
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

/** Asigna de verdad (simular: false). Con `reasignar` mueve también los que están en otro grupo. */
export function useAsignarLote() {
  const qc = useQueryClient();
  return useMutation<AsignarLoteResponse, AdminApiError, AsignarLoteEntrada>({
    mutationFn: (body) =>
      maestrosFetch(MAESTROS_LOTE_API.asignaciones, AsignarLoteResponseSchema, {
        method: "POST",
        body: { ...body, simular: false },
      }),
    retry: false,
    onSuccess: () => invalidarTrasEscritura(qc),
  });
}

/** Quita varias asignaciones (`pedidos`) o todas las de un grupo (`grupoId` + `todos`). */
export function useQuitarAsignacionesLote() {
  const qc = useQueryClient();
  return useMutation<QuitarAsignacionesLoteResponse, AdminApiError, QuitarAsignacionesLoteBody>({
    mutationFn: (body) =>
      maestrosFetch(MAESTROS_LOTE_API.asignaciones, QuitarAsignacionesLoteResponseSchema, {
        method: "DELETE",
        body,
      }),
    retry: false,
    onSuccess: () => invalidarTrasEscritura(qc),
  });
}
