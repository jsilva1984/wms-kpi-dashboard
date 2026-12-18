"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  CorridaEcomResponseSchema,
  CorridasEcomResponseSchema,
  ErrorOlasEcomSchema,
  OLAS_ECOM_API,
  olasEcomKeys,
  PropuestaOlasEcomResponseSchema,
  SiguienteEcomResponseSchema,
  type CorridaEcom,
  type CrearCorridaEcomBody,
  type OlaEcom,
  type PropuestaOlasEcomResponse,
  type SiguienteEcomResponse,
} from "@/schemas/planificacion/olasEcom";

/** La propuesta se lee del WMS en vivo: 60 s de caché por filtro (navegar entre filtros es instantáneo). */
const STALE_PROPUESTA = 60_000;
const STALE_CORRIDAS = 60_000;
/** Si otro pedido tiene la ola tomada (`ola: null` + `continuar`), se reintenta a los 5 s. */
const ESPERA_OCUPADO_MS = 5_000;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/planificar/olas-ecom/*. Extiende NoEcomApiError para reusar `ErrorCarga` (403 → "Sin acceso").
 * `message` es el `mensaje` del servidor; `codigo` el `error` (`CONFLICTO`, `WMS_ERROR`…).
 */
export class OlasEcomApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "OlasEcomApiError";
  }

  /** 409: la propuesta cambió en el WMS desde que se leyó. */
  get conflicto(): boolean {
    return this.status === 409 || this.codigo === "CONFLICTO";
  }
}

const ErrorGenericoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<OlasEcomApiError> {
  const json: unknown = await res.json().catch(() => null);
  const propio = ErrorOlasEcomSchema.safeParse(json);
  const generico = ErrorGenericoSchema.safeParse(json);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : generico.success ? generico.data.error : null;
    const mensaje =
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : propio.success
          ? propio.data.mensaje
          : `No tenés permiso para ${que}.`;
    return new OlasEcomApiError(mensaje, codigo, res.status);
  }
  if (propio.success) return new OlasEcomApiError(propio.data.mensaje, propio.data.error, res.status);
  if (generico.success) {
    return new OlasEcomApiError(generico.data.mensaje ?? `El servidor respondió ${res.status}.`, generico.data.error, res.status);
  }
  return new OlasEcomApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  let res: Response;
  try {
    // Sin timeout del lado del cliente: `siguiente` escribe en el WMS y puede tardar.
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new OlasEcomApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new OlasEcomApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

export const aErrorOlasEcom = (e: unknown): OlasEcomApiError =>
  e instanceof OlasEcomApiError
    ? e
    : new OlasEcomApiError(e instanceof Error && e.message ? e.message : "Error inesperado.", null, 0);

const clavePropuestas = [...olasEcomKeys.todo, "propuesta"] as const;

function invalidarTodo(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: clavePropuestas });
  void qc.invalidateQueries({ queryKey: olasEcomKeys.corridas() });
}

/* ---------------- Consultas ---------------- */

/** Filtro ya resuelto (con el tope del tipo y booleanos), el mismo que usa `olasEcomKeys.propuesta`. */
export type FiltroPropuestaEcom = Parameters<typeof olasEcomKeys.propuesta>[0];

const bit = (b: boolean) => (b ? "1" : "0");

export function urlPropuesta(f: FiltroPropuestaEcom): string {
  const qs = new URLSearchParams({
    courier: f.courier,
    sameday: bit(f.sameday),
    tipo: f.tipo,
    unidades: String(f.unidades),
    incluirSu: bit(f.incluirSu),
    incompleta: bit(f.incompleta),
  });
  return `${OLAS_ECOM_API.propuesta}?${qs.toString()}`;
}

/**
 * Propuesta de olas para el filtro (lee el WMS en vivo). Mantiene la propuesta anterior mientras llega la nueva
 * (`isPlaceholderData`) y no se relee al volver a la pestaña: la selección del usuario no cambia sola.
 */
export function usePropuestaOlasEcom(f: FiltroPropuestaEcom) {
  return useQuery<PropuestaOlasEcomResponse, OlasEcomApiError>({
    queryKey: olasEcomKeys.propuesta(f),
    queryFn: ({ signal }) => pedir(urlPropuesta(f), { method: "GET", signal }, PropuestaOlasEcomResponseSchema, "ver Olas Ecom"),
    staleTime: STALE_PROPUESTA,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: reintentar,
  });
}

/** Últimas 10 corridas (la en curso primero). */
export function useCorridasOlasEcom() {
  return useQuery<CorridaEcom[], OlasEcomApiError>({
    queryKey: olasEcomKeys.corridas(),
    queryFn: ({ signal }) =>
      pedir(OLAS_ECOM_API.corridas, { method: "GET", signal }, CorridasEcomResponseSchema, "ver las corridas de Olas Ecom").then(
        (r) => r.corridas
      ),
    staleTime: STALE_CORRIDAS,
    retry: reintentar,
  });
}

/* ---------------- Mutaciones ---------------- */

/** Crea la corrida (exige GUARDAR). Todavía no escribe en el WMS. 409 = la propuesta cambió. */
export function useCrearCorridaOlasEcom() {
  const qc = useQueryClient();
  return useMutation<CorridaEcom, OlasEcomApiError, CrearCorridaEcomBody>({
    mutationFn: (body) =>
      pedir(
        OLAS_ECOM_API.corridas,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        CorridaEcomResponseSchema,
        "planificar olas Ecom en el WMS"
      ).then((r) => r.corrida),
    retry: false,
    onSuccess: () => void qc.invalidateQueries({ queryKey: olasEcomKeys.corridas() }),
  });
}

/** POST siguiente: ESCRIBE EN EL WMS (una ola). */
export const siguienteOlaEcom = (id: number): Promise<SiguienteEcomResponse> =>
  pedir(OLAS_ECOM_API.siguiente(id), { method: "POST" }, SiguienteEcomResponseSchema, "planificar olas Ecom en el WMS");

const cancelarCorrida = (id: number): Promise<CorridaEcom> =>
  pedir(OLAS_ECOM_API.cancelar(id), { method: "POST" }, CorridaEcomResponseSchema, "cancelar corridas de Olas Ecom").then(
    (r) => r.corrida
  );

/** Cancela una corrida: las olas sin ejecutar quedan `cancelada`. */
export function useCancelarCorridaOlasEcom() {
  const qc = useQueryClient();
  return useMutation<CorridaEcom, OlasEcomApiError, number>({
    mutationFn: cancelarCorrida,
    retry: false,
    onSuccess: () => invalidarTodo(qc),
  });
}

/* ---------------- Bucle de ejecución ---------------- */

/**
 * - `inactiva`: no se sigue ninguna corrida.
 * - `ejecutando`: pidiendo olas al servidor (escribe en el WMS).
 * - `deteniendo`: se pidió cancelar; termina la ola en curso y se cancela la corrida.
 * - `frenada`: un pedido HTTP falló; el usuario elige Continuar o Cancelar.
 * - `terminada`: la corrida ya no está en curso.
 */
export type FaseCorridaEcom = "inactiva" | "ejecutando" | "deteniendo" | "frenada" | "terminada";

const pausa = async (ms: number, cortar: () => boolean) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin && !cortar()) {
    await new Promise<void>((r) => setTimeout(r, Math.min(250, fin - Date.now())));
  }
};

/**
 * Ejecuta una corrida desde el navegador: POST `siguiente` de a uno mientras el servidor diga `continuar`, con
 * `corrida.pausaSeg` entre olas. Un error HTTP frena el bucle (no se reintenta una escritura sola). Si la pantalla se
 * desmonta deja de pedir: la corrida queda en curso y se puede continuar.
 */
export function useEjecucionOlasEcom() {
  const qc = useQueryClient();
  const [fase, setFase] = useState<FaseCorridaEcom>("inactiva");
  const [corrida, setCorrida] = useState<CorridaEcom | null>(null);
  const [ultima, setUltima] = useState<OlaEcom | null>(null);
  const [error, setError] = useState<OlasEcomApiError | null>(null);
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
        setError(aErrorOlasEcom(e));
        setFase("frenada");
      } finally {
        invalidarTodo(qc);
      }
    },
    [qc]
  );

  const bucle = useCallback(
    async (inicial: CorridaEcom) => {
      if (corriendo.current) return;
      corriendo.current = true;
      detener.current = false;
      setError(null);
      setFase("ejecutando");
      const id = inicial.id;
      try {
        while (!cortar()) {
          let r: SiguienteEcomResponse;
          try {
            r = await siguienteOlaEcom(id);
          } catch (e) {
            if (!vivo.current) return;
            setError(aErrorOlasEcom(e));
            setFase("frenada");
            void qc.invalidateQueries({ queryKey: olasEcomKeys.corridas() });
            return;
          }
          if (!vivo.current) return;
          setCorrida(r.corrida);
          if (r.ola) setUltima(r.ola);
          if (!r.continuar) {
            setFase("terminada");
            invalidarTodo(qc);
            return;
          }
          if (r.ola === null) {
            setEsperandoOtro(true);
            await pausa(ESPERA_OCUPADO_MS, cortar);
            setEsperandoOtro(false);
          } else if (r.corrida.pausaSeg > 0) {
            await pausa(r.corrida.pausaSeg * 1000, cortar);
          }
        }
        if (vivo.current && detener.current) await terminarCancelando(id);
      } finally {
        corriendo.current = false;
        if (vivo.current) setEsperandoOtro(false);
      }
    },
    [cortar, qc, terminarCancelando]
  );

  /** Empieza (o retoma) a seguir una corrida en curso. */
  const iniciar = useCallback(
    (c: CorridaEcom) => {
      if (corriendo.current) return;
      if (corrida?.id !== c.id) setUltima(null);
      setCorrida(c);
      if (c.estado !== "en_curso") {
        setFase("terminada");
        return;
      }
      void bucle(c);
    },
    [bucle, corrida]
  );

  /** Después de un error HTTP: vuelve a pedir la siguiente ola. */
  const continuar = useCallback(() => {
    if (corrida && !corriendo.current) void bucle(corrida);
  }, [bucle, corrida]);

  /** Deja de pedir después de la ola en curso y cancela la corrida (si está frenada, cancela ya). */
  const detenerCorrida = useCallback(() => {
    if (!corrida) return;
    detener.current = true;
    setFase("deteniendo");
    if (!corriendo.current) void terminarCancelando(corrida.id);
  }, [corrida, terminarCancelando]);

  /** Olvida la corrida seguida. Solo si no se está ejecutando. */
  const reset = useCallback(() => {
    if (corriendo.current) return;
    setFase("inactiva");
    setCorrida(null);
    setUltima(null);
    setError(null);
  }, []);

  return {
    fase,
    corrida,
    /** Última ola que devolvió el servidor en esta sesión. */
    ultima,
    error,
    esperandoOtro,
    /** El bucle está activo (ejecutando o deteniendo). */
    activa: fase === "ejecutando" || fase === "deteniendo",
    iniciar,
    continuar,
    detener: detenerCorrida,
    reset,
  };
}

export type EjecucionOlasEcom = ReturnType<typeof useEjecucionOlasEcom>;
