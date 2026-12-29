"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  EliminarInterlocalResponseSchema,
  GuardarInterlocalResponseSchema,
  INTERLOCALES_API,
  interlocalesKeys,
  InterlocalesResponseSchema,
  type GuardarInterlocalBody,
  type GuardarInterlocalResponse,
  type InterlocalesResponse,
} from "@/schemas/expedicion/interlocales";

const UN_MINUTO = 60_000;

/* ---------------- Errores ---------------- */

/** Error de interlocales, hojas de ruta y control de bultos (mismo formato). Extiende NoEcomApiError para reusar `ErrorCarga` y `sinAcceso`. */
export class InterlocalesApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "InterlocalesApiError";
  }
}

/** Forma común de los errores de Expedición; los códigos cambian según el módulo. */
const ErrorExpedicionSchema = z.object({ error: z.string(), mensaje: z.string() });

async function errorDeInterlocales(res: Response): Promise<InterlocalesApiError> {
  const json: unknown = await res.json().catch(() => null);
  const propio = ErrorExpedicionSchema.safeParse(json);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : propio.success ? propio.data.error : null;
    return new InterlocalesApiError(
      res.status === 401 ? "Tu sesión venció. Volvé a iniciar sesión." : "No tenés permiso para esta acción de Expedición.",
      codigo,
      res.status
    );
  }
  if (propio.success) return new InterlocalesApiError(propio.data.mensaje, propio.data.error, res.status);
  return new InterlocalesApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

export async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new InterlocalesApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeInterlocales(res);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) {
    throw new InterlocalesApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

export const conJson =(method: "POST" | "PUT" | "DELETE", body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- GET ---------------- */

/** Interlocales pendientes y datos del formulario. Se refresca sola cada minuto. */
export function useInterlocales() {
  return useQuery<InterlocalesResponse, InterlocalesApiError>({
    queryKey: interlocalesKeys.todo,
    queryFn: ({ signal }) => pedir(INTERLOCALES_API.base, { method: "GET", signal }, InterlocalesResponseSchema),
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    retry: reintentar,
  });
}

/* ---------------- Escrituras (sin reintentos: un alta repetida gastaría otro número) ---------------- */

export interface GuardarInterlocalVars {
  datos: GuardarInterlocalBody;
  /** null = alta. */
  edicion: { id: number; version: number } | null;
}

export function useGuardarInterlocal() {
  const qc = useQueryClient();
  return useMutation<GuardarInterlocalResponse, InterlocalesApiError, GuardarInterlocalVars>({
    mutationKey: [...interlocalesKeys.todo, "guardar"],
    mutationFn: ({ datos, edicion }) =>
      edicion
        ? pedir(
            INTERLOCALES_API.uno(edicion.id),
            conJson("PUT", { version: edicion.version, datos }),
            GuardarInterlocalResponseSchema
          )
        : pedir(INTERLOCALES_API.base, conJson("POST", datos), GuardarInterlocalResponseSchema),
    retry: false,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: interlocalesKeys.todo });
    },
  });
}

export function useEliminarInterlocal() {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, InterlocalesApiError, { id: number; version: number }>({
    mutationKey: [...interlocalesKeys.todo, "eliminar"],
    mutationFn: ({ id, version }) =>
      pedir(INTERLOCALES_API.uno(id), conJson("DELETE", { version }), EliminarInterlocalResponseSchema),
    retry: false,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: interlocalesKeys.todo });
    },
  });
}
