"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import {
  REFRESCO_STATUS_OLEADAS_MS,
  STATUS_OLEADAS_API,
  statusOleadasKey,
  StatusOleadasResponseSchema,
  type StatusOleadasResponse,
} from "@/schemas/planificacion/statusOleadas";

const STALE_STATUS_OLEADAS = 30_000;

/** Extiende NoEcomApiError para reusar `ErrorCarga` (403 → "Sin acceso"). */
export class StatusOleadasApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "StatusOleadasApiError";
  }
}

const ErrorGenericoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response): Promise<StatusOleadasApiError> {
  const parsed = ErrorGenericoSchema.safeParse(await res.json().catch(() => null));
  const codigo = parsed.success ? parsed.data.error : null;
  const mensaje = parsed.success ? parsed.data.mensaje : undefined;
  if (res.status === 401) {
    return new StatusOleadasApiError("Tu sesión venció. Volvé a iniciar sesión.", codigo, 401);
  }
  const porDefecto =
    res.status === 403 ? "No tenés permiso para ver el Status de oleadas." : `El servidor respondió ${res.status}.`;
  return new StatusOleadasApiError(mensaje ?? porDefecto, codigo, res.status);
}

async function pedirOleadas(desde: string, hasta: string, signal: AbortSignal): Promise<StatusOleadasResponse> {
  const qs = new URLSearchParams({ desde, hasta });
  let res: Response;
  try {
    res = await fetch(`${STATUS_OLEADAS_API}?${qs.toString()}`, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new StatusOleadasApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res);
  const parsed = StatusOleadasResponseSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) {
    throw new StatusOleadasApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/** Oleadas entre `desde` y `hasta` ('YYYY-MM-DD', inclusive). Se relee sola con la pantalla abierta. */
export function useStatusOleadas(desde: string, hasta: string, habilitado = true) {
  return useQuery<StatusOleadasResponse, StatusOleadasApiError>({
    queryKey: statusOleadasKey(desde, hasta),
    queryFn: ({ signal }) => pedirOleadas(desde, hasta, signal),
    enabled: habilitado,
    staleTime: STALE_STATUS_OLEADAS,
    refetchInterval: REFRESCO_STATUS_OLEADAS_MS,
    placeholderData: keepPreviousData,
    retry: reintentar,
  });
}
