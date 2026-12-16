"use client";

import { useCallback, useEffect, useState } from "react";
import {
  keepPreviousData,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  ClientesWmsResponseSchema,
  EjecutarResponseSchema,
  PAUSA_ENTRE_PLANES_MS,
  PREDESPACHO_API,
  predespachoKeys,
  PredespachoResponseSchema,
  ValidarResponseSchema,
  type ClienteWms,
  type CrearPlanBody,
  type EjecutarBody,
  type Plan,
  type PredespachoResponse,
  type ValidarBody,
  type ValidarResponse,
} from "@/schemas/predespacho/predespacho";

/** La vista solo cambia al crear, eliminar o ejecutar planes (que escriben o invalidan la caché). */
const STALE_VISTA = 2 * 60_000;
/** El maestro de clientes del WMS cambia poco. */
const STALE_CLIENTES = 5 * 60_000;
/** Espera antes de buscar clientes mientras se tipea. */
const DEBOUNCE_MS = 300;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/remanentes/predespacho/*. Extiende NoEcomApiError para reusar `ErrorCarga`
 * (403 → "Sin acceso"). `message` es el `mensaje` del servidor cuando lo hay.
 */
export class PredespachoApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "PredespachoApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<PredespachoApiError> {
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
    return new PredespachoApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new PredespachoApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new PredespachoApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

/** fetch + validación Zod de la respuesta. `que` completa los mensajes de permiso. */
async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new PredespachoApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new PredespachoApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

const aError = (e: unknown): PredespachoApiError =>
  e instanceof PredespachoApiError
    ? e
    : new PredespachoApiError(e instanceof Error && e.message ? e.message : "Error inesperado.", null, 0);

/* ---------------- Vista ---------------- */

/** Planes pendientes + ejecutados de los últimos 30 días + `puedeEjecutar`. */
export function usePredespacho() {
  return useQuery<PredespachoResponse, PredespachoApiError>({
    queryKey: predespachoKeys.vista(),
    queryFn: ({ signal }) =>
      pedir(
        PREDESPACHO_API.base,
        { method: "GET", signal },
        PredespachoResponseSchema,
        "ver Status Remanentes · Predespacho"
      ),
    staleTime: STALE_VISTA,
    retry: reintentar,
  });
}

/* ---------------- Clientes ---------------- */

function useDebounce<T>(valor: T, ms: number): T {
  const [demorado, setDemorado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setDemorado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return demorado;
}

/** Clientes del WMS para un texto (debounce; habilitado con ≥ 2 caracteres; hasta 20 resultados). */
export function useBuscarClientes(q: string) {
  const termino = useDebounce(q.trim(), DEBOUNCE_MS);
  const habilitado = termino.length >= 2;
  const query = useQuery<ClienteWms[], PredespachoApiError>({
    queryKey: predespachoKeys.clientes(termino),
    queryFn: ({ signal }) =>
      pedir(
        `${PREDESPACHO_API.clientes}?${new URLSearchParams({ q: termino }).toString()}`,
        { method: "GET", signal },
        ClientesWmsResponseSchema,
        "buscar clientes del WMS"
      ).then((r) => r.clientes.slice(0, 20)),
    enabled: habilitado,
    staleTime: STALE_CLIENTES,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
  return {
    clientes: habilitado ? (query.data ?? []) : [],
    buscando: habilitado && query.isFetching,
    error: habilitado ? query.error : null,
    termino,
    habilitado,
    escribiendo: q.trim() !== termino,
  };
}

/* ---------------- Mutaciones ---------------- */

/** Valida contenedores contra el Pre despacho del WMS para un cliente destino (solo lee). */
export function useValidar() {
  return useMutation<ValidarResponse, PredespachoApiError, ValidarBody>({
    mutationFn: (body) =>
      pedir(
        PREDESPACHO_API.validar,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        ValidarResponseSchema,
        "validar contenedores"
      ),
  });
}

/** Crea un plan (el servidor revalida en el WMS) y guarda la vista que responde. */
export function useCrearPlan() {
  const qc = useQueryClient();
  return useMutation<PredespachoResponse, PredespachoApiError, CrearPlanBody>({
    mutationFn: (body) =>
      pedir(
        PREDESPACHO_API.base,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        PredespachoResponseSchema,
        "crear planes de predespacho"
      ),
    onSuccess: (data) => qc.setQueryData(predespachoKeys.vista(), data),
  });
}

/** Elimina un plan pendiente (id) y guarda la vista que responde. */
export function useEliminarPlan() {
  const qc = useQueryClient();
  return useMutation<PredespachoResponse, PredespachoApiError, string>({
    mutationFn: (plan) =>
      pedir(
        `${PREDESPACHO_API.base}?${new URLSearchParams({ plan }).toString()}`,
        { method: "DELETE" },
        PredespachoResponseSchema,
        "eliminar planes de predespacho"
      ),
    onSuccess: (data) => qc.setQueryData(predespachoKeys.vista(), data),
  });
}

/* ---------------- Ejecución en secuencia ---------------- */

export type ProgresoEjecucion = {
  /** 1-based: plan que se está ejecutando. */
  actual: number;
  total: number;
  /** Nombre del plan en curso. */
  nombre: string;
};

/** Resultado de un plan: `plan` si el servidor respondió (EJECUTADO / PARCIAL / ERROR), o `error`. */
export type ResultadoEjecucion =
  | { id: string; nombre: string; plan: Plan; error: null }
  | { id: string; nombre: string; plan: null; error: PredespachoApiError };

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const CLAVE_EJECUTAR = [...predespachoKeys.todo, "ejecutar"] as const;

/** ¿Hay una ejecución de planes en curso (en cualquier componente)? Para deshabilitar el resto de la pantalla. */
export function useEjecutandoPredespacho(): boolean {
  return useIsMutating({ mutationKey: CLAVE_EJECUTAR }) > 0;
}

/**
 * Predespacha planes de a uno (POST ejecutar con confirmación "GUARDAR"), con `PAUSA_ENTRE_PLANES_MS`
 * entre planes. Un error en un plan (409, 502…) no corta los siguientes. Sin reintentos: escribe en el WMS.
 * Al terminar invalida la vista.
 */
export function useEjecutarPlanes() {
  const qc = useQueryClient();
  const [progreso, setProgreso] = useState<ProgresoEjecucion | null>(null);
  const [resultados, setResultados] = useState<ResultadoEjecucion[]>([]);

  const mutacion = useMutation<ResultadoEjecucion[], Error, readonly string[]>({
    mutationKey: CLAVE_EJECUTAR,
    retry: false,
    mutationFn: async (ids) => {
      const vista = qc.getQueryData<PredespachoResponse>(predespachoKeys.vista());
      const nombreDe = (id: string) => vista?.pendientes.find((p) => p.id === id)?.nombre ?? id;
      const salida: ResultadoEjecucion[] = [];
      setResultados([]);
      for (const [i, id] of ids.entries()) {
        if (i > 0) await esperar(PAUSA_ENTRE_PLANES_MS);
        const nombre = nombreDe(id);
        setProgreso({ actual: i + 1, total: ids.length, nombre });
        const body: EjecutarBody = { plan: id, confirmacion: "GUARDAR" };
        let r: ResultadoEjecucion;
        try {
          const { plan } = await pedir(
            PREDESPACHO_API.ejecutar,
            { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
            EjecutarResponseSchema,
            "predespachar planes"
          );
          r = { id, nombre: plan.nombre, plan, error: null };
        } catch (e) {
          r = { id, nombre, plan: null, error: aError(e) };
        }
        salida.push(r);
        setResultados([...salida]);
      }
      return salida;
    },
    onSettled: () => {
      setProgreso(null);
      void qc.invalidateQueries({ queryKey: predespachoKeys.vista() });
    },
  });

  const { mutate, reset: resetMutacion, isPending } = mutacion;

  const ejecutar = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0) return;
      mutate(ids);
    },
    [mutate]
  );

  const reset = useCallback(() => {
    resetMutacion();
    setResultados([]);
    setProgreso(null);
  }, [resetMutacion]);

  return {
    ejecutar,
    ejecutando: isPending,
    progreso,
    resultados,
    /** Terminó una corrida (hay resumen para mostrar). */
    terminado: mutacion.isSuccess,
    reset,
  };
}
