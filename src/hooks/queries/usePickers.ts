"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  AsignarPickersResponseSchema,
  HistorialPickersResponseSchema,
  OlasPickersResponseSchema,
  PICKERS_API,
  pickersKeys,
  type AsignarPickersBody,
  type AsignarPickersResponse,
  type HistorialPickersResponse,
  type OlasPickersResponse,
} from "@/schemas/planificacion/pickers";

/** Las olas se leen del WMS en vivo: 30 s de caché (volver a la pantalla es instantáneo). */
const STALE_OLAS = 30_000;
const STALE_HISTORIAL = 60_000;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/planificar/pickers*. Extiende NoEcomApiError para reusar `ErrorCarga` (403 → "Sin acceso").
 * `message` es el `mensaje` del servidor; `codigo` el `error` (`WMS_ERROR`, `VALIDACION`…).
 */
export class PickersApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "PickersApiError";
  }
}

const ErrorGenericoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<PickersApiError> {
  const json: unknown = await res.json().catch(() => null);
  const generico = ErrorGenericoSchema.safeParse(json);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : generico.success ? generico.data.error : null;
    const mensaje =
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : generico.success && generico.data.mensaje
          ? generico.data.mensaje
          : `No tenés permiso para ${que}.`;
    return new PickersApiError(mensaje, codigo, res.status);
  }
  if (generico.success) {
    return new PickersApiError(generico.data.mensaje ?? `El servidor respondió ${res.status}.`, generico.data.error, res.status);
  }
  return new PickersApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  let res: Response;
  try {
    // Sin timeout del lado del cliente: asignar escribe en el WMS ola por ola y puede tardar.
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new PickersApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new PickersApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/** Prefijo de todas las consultas de historial (para invalidar cualquier rango). */
export const claveHistorialPickers = ["planificar", "pickers", "historial"] as const;

/* ---------------- Consultas ---------------- */

/**
 * Olas No Ecom PI_PENDIENTE sin agrupación, con el cálculo de pickers. No se relee al volver a la pestaña: los
 * nombres y pickers que el usuario editó no cambian solos.
 */
export function useOlasPickers() {
  return useQuery<OlasPickersResponse, PickersApiError>({
    queryKey: pickersKeys.olas,
    queryFn: ({ signal }) => pedir(PICKERS_API.olas, { method: "GET", signal }, OlasPickersResponseSchema, "ver Asignar pickers"),
    staleTime: STALE_OLAS,
    refetchOnWindowFocus: false,
    retry: reintentar,
  });
}

/** Asignaciones registradas entre `desde` y `hasta` ('YYYY-MM-DD', inclusive). */
export function useHistorialPickers(desde: string, hasta: string, habilitado = true) {
  return useQuery<HistorialPickersResponse, PickersApiError>({
    queryKey: pickersKeys.historial(desde, hasta),
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({ desde, hasta });
      return pedir(
        `${PICKERS_API.historial}?${qs.toString()}`,
        { method: "GET", signal },
        HistorialPickersResponseSchema,
        "ver el historial de pickers"
      );
    },
    enabled: habilitado,
    staleTime: STALE_HISTORIAL,
    placeholderData: keepPreviousData,
    retry: reintentar,
  });
}

/* ---------------- Mutación ---------------- */

/**
 * POST: asigna y guarda la agrupación en el WMS, ola por ola (ESCRIBE). Una falla de una ola no corta el resto: viene
 * en `resultados`. Al terminar (bien o mal) se invalidan las olas y todo el historial.
 */
export function useAsignarPickers() {
  const qc = useQueryClient();
  return useMutation<AsignarPickersResponse, PickersApiError, AsignarPickersBody>({
    mutationFn: (body) =>
      pedir(
        PICKERS_API.olas,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
        AsignarPickersResponseSchema,
        "asignar pickers en el WMS"
      ),
    retry: false,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: pickersKeys.olas });
      void qc.invalidateQueries({ queryKey: claveHistorialPickers });
    },
  });
}

export const aErrorPickers = (e: unknown): PickersApiError =>
  e instanceof PickersApiError
    ? e
    : new PickersApiError(e instanceof Error && e.message ? e.message : "Error inesperado.", null, 0);
