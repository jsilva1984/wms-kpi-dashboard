"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  CerrarPlanResponseSchema,
  CorridaGrtResponseSchema,
  CorridasGrtResponseSchema,
  GRT_API,
  grtKeys,
  LecturaGrtResponseSchema,
  LineasGrtResponseSchema,
  OpcionesGrtResponseSchema,
  PlanesGrtResponseSchema,
  SiguienteGrtResponseSchema,
  type CerrarPlanBodySchema,
  type CorridaGrt,
  type CrearCorridaBody,
  type LecturaGrtResponse,
  type LineasGrtResponse,
  type OpcionesGrtResponse,
  type PlanGrt,
  type PlanesGrtResponse,
  type SiguienteGrtResponse,
} from "@/schemas/planificacion/grt";

/** Líneas, planes y corridas cambian con lo que hace la gente en la pantalla (mutaciones invalidan). */
const STALE_DATOS = 60_000;
/** Sectores y pickers del WMS cambian muy poco. */
const STALE_OPCIONES = 10 * 60_000;
/** Si otro pedido tiene el plan tomado (`plan: null` + `continuar`), se reintenta a los 5 s. */
const ESPERA_OCUPADO_MS = 5_000;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/planificar/*. Extiende NoEcomApiError para reusar `ErrorCarga` (403 → "Sin acceso").
 * `message` es el `mensaje` del servidor cuando lo hay.
 */
export class PlanificarApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "PlanificarApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<PlanificarApiError> {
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
    return new PlanificarApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new PlanificarApiError(interno.data.mensaje ?? `El servidor respondió ${res.status}.`, interno.data.error, res.status);
  }
  return new PlanificarApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function llamar(url: string, init: RequestInit, que: string): Promise<Response> {
  let res: Response;
  try {
    // Sin timeout del lado del cliente: `siguiente` puede tardar varios minutos.
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new PlanificarApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  return res;
}

/** fetch + validación Zod de la respuesta. `que` completa los mensajes de permiso. */
export async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  const res = await llamar(url, init, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new PlanificarApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

export const JSON_HEADERS = { "Content-Type": "application/json" } as const;

export function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

export const aErrorPlanificar = (e: unknown): PlanificarApiError =>
  e instanceof PlanificarApiError
    ? e
    : new PlanificarApiError(e instanceof Error && e.message ? e.message : "Error inesperado.", null, 0);

function invalidarTodo(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: grtKeys.lineas() });
  void qc.invalidateQueries({ queryKey: grtKeys.planes() });
  void qc.invalidateQueries({ queryKey: grtKeys.corridas() });
}

/* ---------------- Consultas ---------------- */

/** Líneas pendientes de la última lectura (sin las reservadas en planes) + `puedeEjecutar`. */
export function useLineasGrt() {
  return useQuery<LineasGrtResponse, PlanificarApiError>({
    queryKey: grtKeys.lineas(),
    queryFn: ({ signal }) => pedir(GRT_API.lineas, { method: "GET", signal }, LineasGrtResponseSchema, "ver Planificar pedidos"),
    staleTime: STALE_DATOS,
    retry: reintentar,
  });
}

/** Sectores, sectores sugeridos y pickers del WMS (para el formulario del plan). */
export function useOpcionesGrt() {
  return useQuery<OpcionesGrtResponse, PlanificarApiError>({
    queryKey: grtKeys.opciones(),
    queryFn: ({ signal }) => pedir(GRT_API.opciones, { method: "GET", signal }, OpcionesGrtResponseSchema, "ver las opciones del WMS"),
    staleTime: STALE_OPCIONES,
    retry: reintentar,
  });
}

/** Planes cerrados, en corrida y ejecutados recientes. */
export function usePlanesGrt() {
  return useQuery<PlanesGrtResponse, PlanificarApiError>({
    queryKey: grtKeys.planes(),
    queryFn: ({ signal }) => pedir(GRT_API.planes, { method: "GET", signal }, PlanesGrtResponseSchema, "ver los planes"),
    staleTime: STALE_DATOS,
    retry: reintentar,
  });
}

/** Últimas corridas (la en curso primero). */
export function useCorridasGrt() {
  return useQuery<CorridaGrt[], PlanificarApiError>({
    queryKey: grtKeys.corridas(),
    queryFn: ({ signal }) =>
      pedir(GRT_API.corridas, { method: "GET", signal }, CorridasGrtResponseSchema, "ver las corridas").then((r) => r.corridas),
    staleTime: STALE_DATOS,
    retry: reintentar,
  });
}

/* ---------------- Mutaciones ---------------- */

/** Relee el WMS (solo lectura, 10-20 s) y reemplaza la foto de líneas pendientes. */
export function useLeerWms() {
  const qc = useQueryClient();
  return useMutation<LecturaGrtResponse, PlanificarApiError, void>({
    mutationFn: () => pedir(GRT_API.lineas, { method: "POST" }, LecturaGrtResponseSchema, "leer del WMS"),
    retry: false,
    onSuccess: () => void qc.invalidateQueries({ queryKey: grtKeys.lineas() }),
  });
}

/** Cuerpo de POST planes tal como lo arma la pantalla (antes de los defaults de Zod). */
export type CerrarPlanEntrada = z.input<typeof CerrarPlanBodySchema>;

/** Cierra un plan (NO toca el WMS): reserva sus líneas. */
export function useCerrarPlan() {
  const qc = useQueryClient();
  return useMutation<PlanGrt, PlanificarApiError, CerrarPlanEntrada>({
    mutationFn: (body) =>
      pedir(
        GRT_API.planes,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        CerrarPlanResponseSchema,
        "armar planes de esa marca"
      ).then((r) => r.plan),
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: grtKeys.lineas() });
      void qc.invalidateQueries({ queryKey: grtKeys.planes() });
    },
  });
}

/** Deshace un plan cerrado: sus líneas vuelven al árbol. */
export function useDeshacerPlan() {
  const qc = useQueryClient();
  return useMutation<void, PlanificarApiError, number>({
    mutationFn: async (id) => {
      await llamar(GRT_API.plan(id), { method: "DELETE" }, "deshacer planes");
    },
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: grtKeys.lineas() });
      void qc.invalidateQueries({ queryKey: grtKeys.planes() });
    },
  });
}

/** Crea una corrida con planes cerrados (exige GUARDAR). Todavía no escribe en el WMS. */
export function useCrearCorrida() {
  const qc = useQueryClient();
  return useMutation<CorridaGrt, PlanificarApiError, CrearCorridaBody>({
    mutationFn: (body) =>
      pedir(
        GRT_API.corridas,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        CorridaGrtResponseSchema,
        "planificar en el WMS"
      ).then((r) => r.corrida),
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: grtKeys.planes() });
      void qc.invalidateQueries({ queryKey: grtKeys.corridas() });
    },
  });
}

const cancelarCorrida = (id: number) =>
  pedir(GRT_API.cancelar(id), { method: "POST" }, CorridaGrtResponseSchema, "cancelar corridas").then((r) => r.corrida);

/** Cancela una corrida: los planes sin ejecutar vuelven a `cerrado`. */
export function useCancelarCorrida() {
  const qc = useQueryClient();
  return useMutation<CorridaGrt, PlanificarApiError, number>({
    mutationFn: cancelarCorrida,
    retry: false,
    onSuccess: () => invalidarTodo(qc),
  });
}

/* ---------------- Bucle de ejecución de una corrida ---------------- */

/**
 * - `inactiva`: no se está siguiendo ninguna corrida.
 * - `ejecutando`: pidiendo planes al servidor (escribe en el WMS).
 * - `deteniendo`: se pidió detener; termina el plan en curso y se cancela la corrida.
 * - `frenada`: un pedido HTTP falló; se espera que el usuario elija Continuar o Cancelar.
 * - `terminada`: la corrida ya no está en curso (completa, cortada, cancelada o error).
 */
export type FaseCorrida = "inactiva" | "ejecutando" | "deteniendo" | "frenada" | "terminada";

const pausa = async (ms: number, cortar: () => boolean) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin && !cortar()) {
    await new Promise<void>((r) => setTimeout(r, Math.min(250, fin - Date.now())));
  }
};

/**
 * Ejecuta una corrida desde el navegador: llama POST `siguiente` de a uno (nunca en paralelo) mientras el servidor
 * diga `continuar`, con `pausaSeg` entre planes. Un error HTTP frena el bucle (no se reintenta una escritura sola).
 * "Detener" deja terminar el plan en curso y cancela la corrida. Si la pantalla se desmonta, deja de pedir (la corrida
 * queda en curso y se puede continuar desde el banner).
 */
export function useEjecucionCorrida() {
  const qc = useQueryClient();
  const [fase, setFase] = useState<FaseCorrida>("inactiva");
  const [corrida, setCorrida] = useState<CorridaGrt | null>(null);
  const [resultados, setResultados] = useState<PlanGrt[]>([]);
  const [error, setError] = useState<PlanificarApiError | null>(null);
  const [esperandoOtro, setEsperandoOtro] = useState(false);
  const corriendo = useRef(false);
  const detener = useRef(false);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const cortar = useCallback(() => detener.current || !vivo.current, []);

  const terminarCancelando = useCallback(
    async (id: number) => {
      try {
        const c = await cancelarCorrida(id);
        if (!vivo.current) return;
        setCorrida(c);
        setFase("terminada");
      } catch (e) {
        if (!vivo.current) return;
        setError(aErrorPlanificar(e));
        setFase("frenada");
      } finally {
        invalidarTodo(qc);
      }
    },
    [qc]
  );

  const bucle = useCallback(
    async (inicial: CorridaGrt) => {
      if (corriendo.current) return;
      corriendo.current = true;
      detener.current = false;
      setError(null);
      setFase("ejecutando");
      const id = inicial.id;
      try {
        while (!cortar()) {
          let r: SiguienteGrtResponse;
          try {
            r = await pedir(GRT_API.siguiente(id), { method: "POST" }, SiguienteGrtResponseSchema, "planificar en el WMS");
          } catch (e) {
            if (!vivo.current) return;
            setError(aErrorPlanificar(e));
            setFase("frenada");
            void qc.invalidateQueries({ queryKey: grtKeys.corridas() });
            return;
          }
          if (!vivo.current) return;
          setCorrida(r.corrida);
          const plan = r.plan;
          if (plan) setResultados((prev) => [...prev.filter((p) => p.id !== plan.id), plan]);
          void qc.invalidateQueries({ queryKey: grtKeys.planes() });
          if (!r.continuar) {
            setFase("terminada");
            invalidarTodo(qc);
            return;
          }
          if (plan === null) {
            setEsperandoOtro(true);
            await pausa(ESPERA_OCUPADO_MS, cortar);
            setEsperandoOtro(false);
          } else if (r.corrida.pausaSeg > 0) {
            await pausa(r.corrida.pausaSeg * 1000, cortar);
          }
        }
        // Se pidió detener (o se desmontó la pantalla).
        if (vivo.current && detener.current) await terminarCancelando(id);
      } finally {
        corriendo.current = false;
        if (vivo.current) setEsperandoOtro(false);
      }
    },
    [cortar, qc, terminarCancelando]
  );

  /** Empieza (o retoma) a seguir una corrida en curso. Si ya se estaba siguiendo esa misma, no hace nada. */
  const iniciar = useCallback(
    (c: CorridaGrt) => {
      if (corriendo.current) return;
      if (corrida?.id !== c.id) setResultados([]);
      setCorrida(c);
      void bucle(c);
    },
    [bucle, corrida]
  );

  /** Después de un error HTTP: vuelve a pedir el siguiente plan. */
  const continuar = useCallback(() => {
    if (corrida && !corriendo.current) void bucle(corrida);
  }, [bucle, corrida]);

  /** Deja de pedir después del plan en curso y cancela la corrida (si está frenada, cancela ya). */
  const detenerCorrida = useCallback(() => {
    if (!corrida) return;
    detener.current = true;
    setFase("deteniendo");
    if (!corriendo.current) void terminarCancelando(corrida.id);
  }, [corrida, terminarCancelando]);

  /** Olvida la corrida seguida (para armar otra). Solo si no se está ejecutando. */
  const reset = useCallback(() => {
    if (corriendo.current) return;
    setFase("inactiva");
    setCorrida(null);
    setResultados([]);
    setError(null);
  }, []);

  return {
    fase,
    corrida,
    /** Planes que devolvió el servidor en esta sesión, en orden de ejecución. */
    resultados,
    error,
    /** Otro pedido tiene tomado el plan: se reintenta a los 5 s. */
    esperandoOtro,
    /** El bucle está activo (ejecutando o deteniendo). */
    activa: fase === "ejecutando" || fase === "deteniendo",
    iniciar,
    continuar,
    detener: detenerCorrida,
    reset,
  };
}

export type EjecucionCorrida = ReturnType<typeof useEjecucionCorrida>;
