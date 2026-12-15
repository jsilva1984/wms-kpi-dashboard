"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  AVANCE_API,
  avanceKeys,
  AvanceCIResponseSchema,
  AvanceRemResponseSchema,
  FeriadosResponseSchema,
  type AgregarFeriadoBody,
  type AvanceCIResponse,
  type AvanceRemResponse,
  type FeriadosResponse,
} from "@/schemas/avance/avance";

/** El avance cambia con la foto del módulo, el plan o los feriados (todos invalidan). */
const STALE_AVANCE = 5 * 60_000;
/** Los feriados solo cambian desde Carga Datos (que invalida al guardar). */
const STALE_FERIADOS = 2 * 60_000;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/{carga-inicial,remanentes}/avance y /api/feriados. Extiende NoEcomApiError
 * para reusar `ErrorCarga` (403 → "Sin acceso"). `message` es el `mensaje` del servidor.
 */
export class AvanceApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "AvanceApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<AvanceApiError> {
  const json: unknown = await res.json().catch(() => null);
  const interno = ErrorInternoSchema.safeParse(json);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : interno.success ? interno.data.error : null;
    const mensaje =
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : interno.success && interno.data.mensaje
          ? interno.data.mensaje
          : `No tenés permiso para ${que}.`;
    return new AvanceApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new AvanceApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new AvanceApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

/** fetch + validación Zod de la respuesta. `que` completa los mensajes de permiso. */
async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new AvanceApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new AvanceApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- Avance ---------------- */

export function useAvanceCI() {
  return useQuery<AvanceCIResponse>({
    queryKey: avanceKeys.carga_inicial(),
    queryFn: ({ signal }) =>
      pedir(
        AVANCE_API.carga_inicial,
        { method: "GET", signal },
        AvanceCIResponseSchema,
        "ver Status Carga Inicial · Avance Plan"
      ),
    staleTime: STALE_AVANCE,
    retry: reintentar,
  });
}

export function useAvanceRem() {
  return useQuery<AvanceRemResponse>({
    queryKey: avanceKeys.remanentes(),
    queryFn: ({ signal }) =>
      pedir(
        AVANCE_API.remanentes,
        { method: "GET", signal },
        AvanceRemResponseSchema,
        "ver Status Remanentes · Avance Plan"
      ),
    staleTime: STALE_AVANCE,
    retry: reintentar,
  });
}

/* ---------------- Feriados ---------------- */

export function useFeriados() {
  return useQuery<FeriadosResponse>({
    queryKey: avanceKeys.feriados(),
    queryFn: ({ signal }) =>
      pedir(AVANCE_API.feriados, { method: "GET", signal }, FeriadosResponseSchema, "ver los feriados"),
    staleTime: STALE_FERIADOS,
    retry: reintentar,
  });
}

function alGuardarFeriados(qc: ReturnType<typeof useQueryClient>, data: FeriadosResponse): void {
  qc.setQueryData(avanceKeys.feriados(), data);
}

function invalidarFeriados(qc: ReturnType<typeof useQueryClient>): void {
  void qc.invalidateQueries({ queryKey: avanceKeys.feriados() });
  void qc.invalidateQueries({ queryKey: avanceKeys.carga_inicial() });
  void qc.invalidateQueries({ queryKey: avanceKeys.remanentes() });
}

export function useAgregarFeriado() {
  const qc = useQueryClient();
  return useMutation<FeriadosResponse, AvanceApiError, AgregarFeriadoBody>({
    mutationFn: (body) =>
      pedir(
        AVANCE_API.feriados,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
        FeriadosResponseSchema,
        "agregar feriados"
      ),
    onSuccess: (data) => alGuardarFeriados(qc, data),
    onSettled: () => invalidarFeriados(qc),
  });
}

/** Recibe la fecha (YYYY-MM-DD) a quitar. */
export function useQuitarFeriado() {
  const qc = useQueryClient();
  return useMutation<FeriadosResponse, AvanceApiError, string>({
    mutationFn: (fecha) =>
      pedir(
        `${AVANCE_API.feriados}?${new URLSearchParams({ fecha }).toString()}`,
        { method: "DELETE" },
        FeriadosResponseSchema,
        "quitar feriados"
      ),
    onSuccess: (data) => alGuardarFeriados(qc, data),
    onSettled: () => invalidarFeriados(qc),
  });
}
