"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  ErrorEtiquetasSchema,
  ETIQUETAS_API,
  etiquetasKeys,
  EtiquetasResponseSchema,
  LoteResponseSchema,
  type EtiquetasResponse,
  type LoteEtiquetas,
  type ReservarEtiquetasBody,
  type ResultadoLoteBody,
} from "@/schemas/expedicion/etiquetas";

/** La próxima etiqueta solo cambia al reservar (desde esta pantalla, que invalida la caché). */
const STALE_ETIQUETAS = 60_000;

/* ---------------- Errores ---------------- */

/** Error de /api/expedicion/etiquetas. Extiende NoEcomApiError para reusar `ErrorCarga` y `sinAcceso`. */
export class EtiquetasApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "EtiquetasApiError";
  }
}

async function errorDeEtiquetas(res: Response): Promise<EtiquetasApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const propio = ErrorEtiquetasSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : propio.success ? propio.data.error : null;
    return new EtiquetasApiError(
      res.status === 401 ? "Tu sesión venció. Volvé a iniciar sesión." : "No tenés permiso para imprimir etiquetas de Expedición.",
      codigo,
      res.status
    );
  }
  const datos = ErrorEtiquetasSchema.safeParse(json);
  if (datos.success) return new EtiquetasApiError(datos.data.mensaje, datos.data.error, res.status);
  return new EtiquetasApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

const formatoInesperado = (status: number) =>
  new EtiquetasApiError("La respuesta del servidor no tiene el formato esperado.", null, status);

async function pedir(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new EtiquetasApiError("No se pudo conectar con el servidor.", null, 0);
  }
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- GET: próxima + historial ---------------- */

async function fetchEtiquetas(signal: AbortSignal): Promise<EtiquetasResponse> {
  const res = await pedir(ETIQUETAS_API.base, { method: "GET", signal });
  if (!res.ok) throw await errorDeEtiquetas(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = EtiquetasResponseSchema.safeParse(json);
  if (!parsed.success) throw formatoInesperado(res.status);
  return parsed.data;
}

/** Próxima etiqueta, últimos lotes y si el usuario puede imprimir. */
export function useEtiquetas() {
  return useQuery<EtiquetasResponse, EtiquetasApiError>({
    queryKey: etiquetasKeys.todo,
    queryFn: ({ signal }) => fetchEtiquetas(signal),
    staleTime: STALE_ETIQUETAS,
    retry: reintentar,
  });
}

/* ---------------- POST: reservar ---------------- */

/** Reserva `cantidad` números y crea el lote `pendiente`. No imprime: imprime el navegador. Sin reintentos (no idempotente). */
export function useReservarEtiquetas() {
  const qc = useQueryClient();
  return useMutation<LoteEtiquetas, EtiquetasApiError, ReservarEtiquetasBody>({
    mutationKey: [...etiquetasKeys.todo, "reservar"],
    mutationFn: async (body) => {
      const res = await pedir(ETIQUETAS_API.base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await errorDeEtiquetas(res);
      const json: unknown = await res.json().catch(() => null);
      const parsed = LoteResponseSchema.safeParse(json);
      if (!parsed.success) throw formatoInesperado(res.status);
      return parsed.data.lote;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: etiquetasKeys.todo });
    },
  });
}

/* ---------------- POST: resultado ---------------- */

export interface ResultadoLoteVars {
  id: number;
  body: ResultadoLoteBody;
}

/**
 * Registra cómo salió una impresión (o reimpresión). Devuelve el lote actualizado si el servidor lo manda con el
 * formato `{ lote }`; si no, `null` (igual se invalida la caché).
 */
export function useResultadoLote() {
  const qc = useQueryClient();
  return useMutation<LoteEtiquetas | null, EtiquetasApiError, ResultadoLoteVars>({
    mutationKey: [...etiquetasKeys.todo, "resultado"],
    mutationFn: async ({ id, body }) => {
      const res = await pedir(ETIQUETAS_API.resultado(id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await errorDeEtiquetas(res);
      const json: unknown = await res.json().catch(() => null);
      const parsed = LoteResponseSchema.safeParse(json);
      return parsed.success ? parsed.data.lote : null;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: etiquetasKeys.todo });
    },
  });
}
