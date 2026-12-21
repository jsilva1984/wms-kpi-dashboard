"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import {
  ErrorPreciosSchema,
  HistorialPreciosResponseSchema,
  PaDestinoResponseSchema,
  PRECIOS_API,
  preciosKeys,
  TransferirPreciosResponseSchema,
  ValidarPreciosResponseSchema,
  type HistorialPreciosResponse,
  type PaDestinoResponse,
  type TransferirPreciosBody,
  type TransferirPreciosResponse,
  type ValidarPreciosBody,
  type ValidarPreciosResponse,
} from "@/schemas/precios/precios";

/* ---------------- Errores ---------------- */

/** Error de /api/precios/*. Extiende NoEcomApiError para reusar `ErrorCarga` y `sinAcceso`. */
export class PreciosApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "PreciosApiError";
  }
}

async function errorDePrecios(res: Response): Promise<PreciosApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401) return new PreciosApiError("Tu sesión venció. Volvé a iniciar sesión.", "NO_AUTENTICADO", 401);
  const e = ErrorPreciosSchema.safeParse(json);
  if (e.success) return new PreciosApiError(e.data.mensaje, e.data.error, res.status);
  if (res.status === 403) return new PreciosApiError("No tenés permiso para usar Precios.", "SIN_PERMISO", 403);
  return new PreciosApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function pedir<S extends z.ZodType>(url: string, schema: S, init: RequestInit): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new PreciosApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDePrecios(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new PreciosApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  return parsed.data;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/* ---------------- Hooks ---------------- */

/** Validar: PT de ingreso con stock de cada SKU (solo lecturas en el WMS). */
export function useValidarPrecios() {
  return useMutation<ValidarPreciosResponse, PreciosApiError, ValidarPreciosBody>({
    mutationFn: (body) => pedir(PRECIOS_API.validar, ValidarPreciosResponseSchema, json(body)),
  });
}

/** Datos de la PA de destino. `numero = null` → no consulta. */
export function usePaDestino(numero: string | null) {
  return useQuery<PaDestinoResponse, PreciosApiError>({
    queryKey: preciosKeys.pa(numero ?? ""),
    queryFn: ({ signal }) => pedir(PRECIOS_API.pa(numero ?? ""), PaDestinoResponseSchema, { method: "GET", signal }),
    enabled: numero !== null && numero !== "",
    staleTime: 60_000,
    retry: false,
  });
}

/** ESCRITURA: transfiere en el WMS (una llamada por SKU). Nunca se reintenta. */
export function useTransferirPrecios() {
  const qc = useQueryClient();
  return useMutation<TransferirPreciosResponse, PreciosApiError, TransferirPreciosBody>({
    mutationFn: (body) => pedir(PRECIOS_API.transferir, TransferirPreciosResponseSchema, json(body)),
    retry: false,
    onSettled: () => void qc.invalidateQueries({ queryKey: preciosKeys.historial }),
  });
}

/** Últimas transferencias registradas. */
export function useHistorialPrecios() {
  return useQuery<HistorialPreciosResponse, PreciosApiError>({
    queryKey: preciosKeys.historial,
    queryFn: ({ signal }) => pedir(PRECIOS_API.historial, HistorialPreciosResponseSchema, { method: "GET", signal }),
    staleTime: 60_000,
  });
}
