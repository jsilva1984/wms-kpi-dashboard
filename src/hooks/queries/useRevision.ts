"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { JSON_HEADERS, pedir, reintentar, type PlanificarApiError } from "@/hooks/queries/usePlanificar";
import { noecomKeys } from "@/schemas/noecom/noecom";
import { grtKeys } from "@/schemas/planificacion/grt";
import {
  EscrituraRevisionResponseSchema,
  REVISION_API,
  RevisionResponseSchema,
  revisionKeys,
  type AgregarRevisionBodySchema,
  type EscrituraRevisionResponse,
  type QuitarRevisionBody,
  type RevisionResponse,
} from "@/schemas/planificacion/revision";

/** La lista cambia solo con lo que hace la gente en la pantalla (las mutaciones la actualizan). */
const STALE_REVISION = 60_000;

/** Prefijo de las queries de Pendientes de planificar No Ecom (`usePendientesNoEcom`). */
const PENDIENTES_NOECOM_PREFIJO = [...noecomKeys.todo, "pendientes"] as const;

/** Tras agregar / quitar: lista nueva en caché + el árbol y Pendientes se vuelven a pedir. */
function trasEscritura(qc: QueryClient, r: EscrituraRevisionResponse) {
  qc.setQueryData<RevisionResponse>(revisionKeys.todo, { pedidos: r.pedidos, puedeEditar: r.puedeEditar });
  void qc.invalidateQueries({ queryKey: revisionKeys.todo });
  void qc.invalidateQueries({ queryKey: grtKeys.lineas() });
  void qc.invalidateQueries({ queryKey: PENDIENTES_NOECOM_PREFIJO });
}

/** Pedidos en revisión (más nuevos primero) + `puedeEditar`. */
export function useRevision() {
  return useQuery<RevisionResponse, PlanificarApiError>({
    queryKey: revisionKeys.todo,
    queryFn: ({ signal }) =>
      pedir(REVISION_API, { method: "GET", signal }, RevisionResponseSchema, "ver los pedidos en revisión"),
    staleTime: STALE_REVISION,
    retry: reintentar,
  });
}

/** Cuerpo de POST tal como lo arma la pantalla (antes del transform de Zod). */
export type AgregarRevisionEntrada = z.input<typeof AgregarRevisionBodySchema>;

/** Manda pedidos a revisión (upsert: si ya estaba, actualiza el motivo). */
export function useAgregarRevision() {
  const qc = useQueryClient();
  return useMutation<EscrituraRevisionResponse, PlanificarApiError, AgregarRevisionEntrada>({
    mutationFn: (body) =>
      pedir(
        REVISION_API,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        EscrituraRevisionResponseSchema,
        "mandar pedidos a revisión"
      ),
    retry: false,
    onSuccess: (r) => trasEscritura(qc, r),
  });
}

/** Saca pedidos de revisión: vuelven al árbol y a Pendientes. */
export function useQuitarRevision() {
  const qc = useQueryClient();
  return useMutation<EscrituraRevisionResponse, PlanificarApiError, QuitarRevisionBody>({
    mutationFn: (body) =>
      pedir(
        REVISION_API,
        { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify(body) },
        EscrituraRevisionResponseSchema,
        "quitar pedidos de revisión"
      ),
    retry: false,
    onSuccess: (r) => trasEscritura(qc, r),
  });
}
