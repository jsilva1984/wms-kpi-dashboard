"use client";

import { useEffect, useRef } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  EjecucionSchema,
  EstadoIngestaResponseSchema,
  INGESTA_API,
  IngestaErrorSchema,
  ingestaKeys,
  type ActualizarIngestaBody,
  type Ejecucion,
  type EstadoIngestaResponse,
  type IngestaError,
  type ModuloIngesta,
} from "@/schemas/ingesta/ingesta";

const STALE_TIME = 30_000;
const POLL_MS = 2_000;
/** Cada cuánto se mira si otra persona actualizó (solo con la pestaña a la vista). */
const VIGILAR_MS = 60_000;

/**
 * Prefijo de las query keys de datos de cada módulo (convención F4/F5):
 * toda query que lea tablas ingeridas del módulo debe empezar con `["datos", modulo, ...]`
 * para que una actualización desde el WMS la invalide automáticamente.
 */
export const datosModuloKey = (m: ModuloIngesta) => ["datos", m] as const;

const actualizarMutationKey = (m: ModuloIngesta) => ["ingesta", m, "actualizar"] as const;

/** Error de /api/ingesta/*: `message` es el `mensaje` del servidor y `codigo` el `error`. */
export class IngestaApiError extends Error {
  readonly codigo: IngestaError["error"] | null;
  readonly status: number;
  readonly reintentarEnSeg?: number;

  constructor(
    mensaje: string,
    codigo: IngestaError["error"] | null,
    status: number,
    reintentarEnSeg?: number
  ) {
    super(mensaje);
    this.name = "IngestaApiError";
    this.codigo = codigo;
    this.status = status;
    if (reintentarEnSeg !== undefined) this.reintentarEnSeg = reintentarEnSeg;
  }
}

async function errorDeRespuesta(res: Response): Promise<IngestaApiError> {
  const json: unknown = await res.json().catch(() => null);
  const parsed = IngestaErrorSchema.safeParse(json);
  if (parsed.success) {
    return new IngestaApiError(
      parsed.data.mensaje,
      parsed.data.error,
      res.status,
      parsed.data.reintentarEnSeg
    );
  }
  return new IngestaApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function pedir(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new IngestaApiError("No se pudo conectar con el servidor.", null, 0);
  }
}

/** GET estado. 403 → `null` (sin permisos del módulo: la barra no se muestra). */
async function fetchEstado(
  modulo: ModuloIngesta,
  signal: AbortSignal
): Promise<EstadoIngestaResponse | null> {
  const res = await pedir(INGESTA_API.estado(modulo), { method: "GET", signal });
  if (res.status === 403) return null;
  if (!res.ok) throw await errorDeRespuesta(res);

  const json: unknown = await res.json().catch(() => null);
  const parsed = EstadoIngestaResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new IngestaApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

async function postActualizar(
  modulo: ModuloIngesta,
  body: ActualizarIngestaBody
): Promise<Ejecucion> {
  const res = await pedir(INGESTA_API.actualizar(modulo), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorDeRespuesta(res);

  const json: unknown = await res.json().catch(() => null);
  const parsed = EjecucionSchema.safeParse(json);
  if (!parsed.success) {
    throw new IngestaApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/**
 * Estado de la ingesta del módulo. Nunca dispara una lectura del WMS: solo consulta
 * el estado. Hace polling cada 2 s únicamente mientras hay una ejecución en curso
 * (de cualquier usuario) o mientras este cliente tiene un POST pendiente.
 */
export function useEstadoIngesta(modulo: ModuloIngesta) {
  // Prefijo ["ingesta", modulo]: cubre "actualizar" (noecom/ecom) e "importar" (produccion,
  // por tramos), para que el polling siga activo entre tramos.
  const mutando = useIsMutating({ mutationKey: ["ingesta", modulo] }) > 0;
  return useQuery({
    queryKey: ingestaKeys.estado(modulo),
    queryFn: ({ signal }) => fetchEstado(modulo, signal),
    staleTime: STALE_TIME,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data === null) return false;
      return mutando || data?.enCurso ? POLL_MS : false;
    },
  });
}

/**
 * Refresca los datos del módulo cuando los actualiza otra persona: consulta el estado cada
 * VIGILAR_MS y al volver a la pestaña, y si hay una ejecución OK nueva invalida ["datos", modulo, …].
 * Tampoco lee el WMS. Va en el layout del módulo, para que siga montado al cambiar de página.
 */
export function useRefrescoAutomatico(modulo: ModuloIngesta) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ingestaKeys.estado(modulo),
    queryFn: ({ signal }) => fetchEstado(modulo, signal),
    staleTime: STALE_TIME,
    refetchInterval: VIGILAR_MS,
    refetchOnWindowFocus: true,
  });
  /** undefined = todavía no se sabe; null = nunca hubo una actualización. */
  const ultima = data === undefined ? undefined : (data?.ultimaOk?.id ?? null);
  const vista = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (ultima === undefined) return;
    const anterior = vista.current;
    vista.current = ultima;
    if (anterior !== undefined && anterior !== ultima) {
      void qc.invalidateQueries({ queryKey: datosModuloKey(modulo) });
    }
  }, [ultima, modulo, qc]);
}

/**
 * Lectura a demanda desde el WMS (POST largo: hasta 1–2 min) para noecom/ecom.
 * `{ dias: 30 }` reemplaza todo el módulo; 7/14 solo los pedidos desde hoy AR − (N − 1).
 * Para "produccion" usar `useImportarProduccion` (rango por tramos).
 */
export function useActualizarWms(modulo: ModuloIngesta) {
  const qc = useQueryClient();
  return useMutation<Ejecucion, IngestaApiError, ActualizarIngestaBody>({
    mutationKey: actualizarMutationKey(modulo),
    mutationFn: (body) => postActualizar(modulo, body),
    onMutate: () => {
      // Refresca el estado enseguida para que aparezca `enCurso`; a partir de ahí
      // `useEstadoIngesta` hace polling cada 2 s (ve la mutación pendiente).
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ingestaKeys.estado(modulo) });
      }, 500);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ingestaKeys.estado(modulo) });
      // Convención F4/F5: los datos del módulo cuelgan de ["datos", modulo, ...].
      void qc.invalidateQueries({ queryKey: datosModuloKey(modulo) });
    },
  });
}
