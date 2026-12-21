"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { AdminApiError } from "@/hooks/queries/useAdmin";
import { AdminErrorSchema } from "@/schemas/admin/admin";
import {
  MAESTROS_API,
  MaestrosEscrituraResponseSchema,
  MaestrosResumenResponseSchema,
  maestrosKeys,
  type AgregarRemaInput,
  type AsignarGrupoInput,
  type FijarGruposClientesInput,
  type ImportarClientesInput,
  type ImportarGruposInput,
  type MaestrosEscrituraResponse,
} from "@/schemas/maestros/maestros";
import { temporalesKeys } from "@/schemas/maestros/temporales";

const STALE_TIME = 60_000;

/** Prefijo de las queries de pantallas de No Ecom (derivados que cambian con los maestros). */
const DATOS_NOECOM_PREFIJO = ["datos", "noecom"] as const;

export async function maestrosFetch<S extends z.ZodType>(
  url: string,
  schema: S,
  init?: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal }
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      signal: init?.signal,
      cache: "no-store",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new AdminApiError("No se pudo conectar con el servidor.", null, 0);
  }

  const json: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const parsed = AdminErrorSchema.safeParse(json);
    if (parsed.success) {
      throw new AdminApiError(parsed.data.mensaje, parsed.data.error, res.status);
    }
    throw new AdminApiError(`El servidor respondió ${res.status}.`, null, res.status);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

export function invalidarTrasEscritura(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: maestrosKeys.resumen });
  void qc.invalidateQueries({ queryKey: DATOS_NOECOM_PREFIJO });
}

/** Mutación de escritura de maestros: valida con `MaestrosEscrituraResponseSchema` e invalida. */
function useEscrituraMaestros<TInput>(
  hacer: (input: TInput) => Promise<MaestrosEscrituraResponse>
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: hacer,
    onSuccess: () => invalidarTrasEscritura(qc),
  });
}

/* ---------------- Query ---------------- */

export function useMaestrosResumen() {
  return useQuery({
    queryKey: maestrosKeys.resumen,
    queryFn: ({ signal }) =>
      maestrosFetch(MAESTROS_API.resumen, MaestrosResumenResponseSchema, { signal }),
    staleTime: STALE_TIME,
  });
}

/* ---------------- Mutaciones ---------------- */

export function useImportarClientes() {
  return useEscrituraMaestros((input: ImportarClientesInput) =>
    maestrosFetch(MAESTROS_API.clientes, MaestrosEscrituraResponseSchema, {
      method: "POST",
      body: input,
    })
  );
}

export function useImportarGrupos() {
  return useEscrituraMaestros((input: ImportarGruposInput) =>
    maestrosFetch(MAESTROS_API.grupos, MaestrosEscrituraResponseSchema, {
      method: "POST",
      body: input,
    })
  );
}

/** PUT grupos: fija los grupos de cada cliente (quitar / mover). Invalida también temporales. */
export function useFijarGruposClientes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FijarGruposClientesInput) =>
      maestrosFetch(MAESTROS_API.grupos, MaestrosEscrituraResponseSchema, {
        method: "PUT",
        body: input,
      }),
    onSuccess: () => {
      invalidarTrasEscritura(qc);
      void qc.invalidateQueries({ queryKey: temporalesKeys.lista });
    },
  });
}

export function useAgregarRema() {
  return useEscrituraMaestros((input: AgregarRemaInput) =>
    maestrosFetch(MAESTROS_API.rema, MaestrosEscrituraResponseSchema, {
      method: "POST",
      body: input,
    })
  );
}

export function useQuitarRema() {
  return useEscrituraMaestros((pedido: string) =>
    maestrosFetch(MAESTROS_API.remaPedido(pedido), MaestrosEscrituraResponseSchema, {
      method: "DELETE",
    })
  );
}

export function useAsignarGrupo() {
  return useEscrituraMaestros((input: AsignarGrupoInput) =>
    maestrosFetch(MAESTROS_API.asignaciones, MaestrosEscrituraResponseSchema, {
      method: "POST",
      body: input,
    })
  );
}

export function useQuitarAsignacion() {
  return useEscrituraMaestros((pedido: string) =>
    maestrosFetch(MAESTROS_API.asignacionPedido(pedido), MaestrosEscrituraResponseSchema, {
      method: "DELETE",
    })
  );
}

export function useRecalcularDerivados() {
  return useEscrituraMaestros<void>(() =>
    maestrosFetch(MAESTROS_API.recalcular, MaestrosEscrituraResponseSchema, { method: "POST" })
  );
}
