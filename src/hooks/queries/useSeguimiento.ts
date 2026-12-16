"use client";

import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  CandidatosResponseSchema,
  SEGUIMIENTO_API,
  seguimientoKeys,
  SeguimientoResponseSchema,
  type AsociarLocalBody,
  type CandidatoCliente,
  type ImportarSeguimientoBody,
  type SeguimientoResponse,
} from "@/schemas/seguimiento/seguimiento";

/** La vista solo cambia al importar, actualizar estados o asociar locales (que escriben la caché). */
const STALE_VISTA = 2 * 60_000;
/** Los candidatos (maestro + Pre despacho) cambian poco. */
const STALE_CANDIDATOS = 5 * 60_000;
/** Espera antes de buscar candidatos mientras se tipea. */
const DEBOUNCE_MS = 300;

const VISTAS = ["seguimiento", "vista"] as const;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/remanentes/seguimiento/*. Extiende NoEcomApiError para reusar `ErrorCarga`
 * (403 → "Sin acceso"). `message` es el `mensaje` del servidor cuando lo hay.
 */
export class SeguimientoApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "SeguimientoApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<SeguimientoApiError> {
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
    return new SeguimientoApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new SeguimientoApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new SeguimientoApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

/** fetch + validación Zod de la respuesta. `que` completa los mensajes de permiso. */
async function pedir<T>(url: string, init: RequestInit, schema: z.ZodType<T>, que: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new SeguimientoApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new SeguimientoApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/**
 * Guarda la respuesta de una mutación como vista de su importación e invalida el resto
 * de las vistas (incluida "ultima"), sin volver a pedir la que se acaba de escribir.
 */
function guardarVista(qc: QueryClient, data: SeguimientoResponse): void {
  const id = data.actual?.id ?? null;
  qc.setQueryData(seguimientoKeys.vista(id), data);
  const clave = seguimientoKeys.vista(id)[2];
  void qc.invalidateQueries({
    queryKey: VISTAS,
    predicate: (q) => q.queryKey[2] !== clave,
  });
}

/* ---------------- Vista ---------------- */

/** Vista de una importación (`null` = la última). */
export function useSeguimiento(importacion: string | null) {
  return useQuery<SeguimientoResponse>({
    queryKey: seguimientoKeys.vista(importacion),
    queryFn: ({ signal }) => {
      const url =
        importacion === null
          ? SEGUIMIENTO_API.base
          : `${SEGUIMIENTO_API.base}?${new URLSearchParams({ importacion }).toString()}`;
      return pedir(url, { method: "GET", signal }, SeguimientoResponseSchema, "ver Status Remanentes · Seguimiento");
    },
    staleTime: STALE_VISTA,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Mutaciones ---------------- */

/**
 * `onVista(id)`: se llama al terminar con la importación de la respuesta (`actual.id`) para que la
 * pantalla pase a mostrarla. Va a nivel hook (no en `mutate`) para que corra aunque el componente
 * que disparó la mutación ya no esté montado.
 */
type OpcionesMutacion = { onVista?: (id: string) => void };

function alTerminar(qc: QueryClient, data: SeguimientoResponse, opciones: OpcionesMutacion): void {
  guardarVista(qc, data);
  if (data.actual) opciones.onVista?.(data.actual.id);
}

/** Importa el Excel (consulta el WMS: ~10–20 s). Devuelve la vista de la importación nueva. */
export function useImportarSeguimiento(opciones: OpcionesMutacion = {}) {
  const qc = useQueryClient();
  return useMutation<SeguimientoResponse, SeguimientoApiError, ImportarSeguimientoBody>({
    mutationFn: (body) =>
      pedir(
        SEGUIMIENTO_API.importar,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        SeguimientoResponseSchema,
        "importar el Excel de Seguimiento"
      ),
    onSuccess: (data) => alTerminar(qc, data, opciones),
  });
}

/** Reconsulta en el WMS los estados de una importación (~10–20 s). */
export function useActualizarEstados(opciones: OpcionesMutacion = {}) {
  const qc = useQueryClient();
  return useMutation<SeguimientoResponse, SeguimientoApiError, string>({
    mutationFn: (importacion) =>
      pedir(
        SEGUIMIENTO_API.estados,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ importacion }) },
        SeguimientoResponseSchema,
        "actualizar los estados de Seguimiento"
      ),
    onSuccess: (data) => alTerminar(qc, data, opciones),
  });
}

/**
 * Elimina una importación (con sus contenedores; las equivalencias de locales se conservan).
 * La respuesta es la vista de la última que queda: se guarda como "última" y `onEliminada` vuelve a ella.
 */
export function useEliminarImportacion(opciones: { onEliminada?: () => void } = {}) {
  const qc = useQueryClient();
  return useMutation<SeguimientoResponse, SeguimientoApiError, string>({
    mutationFn: (importacion) =>
      pedir(
        `${SEGUIMIENTO_API.base}?${new URLSearchParams({ importacion }).toString()}`,
        { method: "DELETE" },
        SeguimientoResponseSchema,
        "eliminar importaciones de Seguimiento"
      ),
    onSuccess: (data, importacion) => {
      qc.removeQueries({ queryKey: seguimientoKeys.vista(importacion) });
      qc.setQueryData(seguimientoKeys.vista(null), data);
      void qc.invalidateQueries({ queryKey: VISTAS, predicate: (q) => q.queryKey[2] !== "ultima" });
      opciones.onEliminada?.();
    },
  });
}

/** Asocia un texto de ENVIAR A con un código de cliente (se guarda y se reutiliza). */
export function useAsociarLocal(opciones: OpcionesMutacion = {}) {
  const qc = useQueryClient();
  return useMutation<SeguimientoResponse, SeguimientoApiError, AsociarLocalBody>({
    mutationFn: (body) =>
      pedir(
        SEGUIMIENTO_API.equivalencias,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        SeguimientoResponseSchema,
        "asociar locales a clientes"
      ),
    onSuccess: (data) => alTerminar(qc, data, opciones),
  });
}

/* ---------------- Candidatos ---------------- */

function useDebounce<T>(valor: T, ms: number): T {
  const [demorado, setDemorado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setDemorado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return demorado;
}

/** Candidatos de cliente para un texto (debounce; habilitado con ≥ 2 caracteres). */
export function useCandidatos(q: string) {
  const termino = useDebounce(q.trim(), DEBOUNCE_MS);
  const habilitado = termino.length >= 2;
  const query = useQuery<CandidatoCliente[]>({
    queryKey: seguimientoKeys.candidatos(termino),
    queryFn: ({ signal }) =>
      pedir(
        `${SEGUIMIENTO_API.equivalencias}?${new URLSearchParams({ q: termino }).toString()}`,
        { method: "GET", signal },
        CandidatosResponseSchema,
        "buscar clientes"
      ).then((r) => r.candidatos),
    enabled: habilitado,
    staleTime: STALE_CANDIDATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
  return {
    candidatos: habilitado ? (query.data ?? []) : [],
    buscando: habilitado && query.isFetching,
    error: query.error,
    termino,
    habilitado,
    escribiendo: q.trim() !== termino,
  };
}
