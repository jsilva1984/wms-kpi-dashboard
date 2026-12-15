"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import { avanceKeys } from "@/schemas/avance/avance";
import {
  AgregarArticulosResponseSchema,
  ArticulosMasterResponseSchema,
  BorrarColeccionResponseSchema,
  BorrarPedidoResponseSchema,
  CARGA_INICIAL_API,
  cargaInicialKeys,
  ColeccionesResponseSchema,
  PlanCIResponseSchema,
  ResumenCIResponseSchema,
  type AgregarArticulosBody,
  type ArticulosMasterResponse,
  type ColeccionesResponse,
  type PlanCI,
  type PlanCIResponse,
  type ResumenCIResponse,
  type TemporadaPlan,
} from "@/schemas/carga-inicial/carga-inicial";

/** La foto solo cambia al "Actualizar", que invalida ["datos","carga_inicial"]. */
const STALE_DATOS = 5 * 60_000;
/** Plan y artículos solo cambian desde Carga Datos (que invalida al guardar). */
const STALE_CONFIG = 2 * 60_000;

const DATOS_CI = ["datos", "carga_inicial"] as const;
const COLECCIONES_CI = ["datos", "carga_inicial", "colecciones"] as const;

/* ---------------- Errores ---------------- */

/**
 * Error de /api/carga-inicial/*. Extiende NoEcomApiError para reusar `ErrorCarga`
 * (403 → "Sin acceso"). `message` es el `mensaje` del servidor cuando lo hay.
 */
export class CargaInicialApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "CargaInicialApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<CargaInicialApiError> {
  const json: unknown = await res.json().catch(() => null);
  // Errores de negocio ({ error, mensaje }) primero: 400/409/500 y también 403 con mensaje propio.
  const interno = ErrorInternoSchema.safeParse(json);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : interno.success ? interno.data.error : null;
    const mensaje =
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : codigo === "MARCA_NO_PERMITIDA"
          ? `No tenés acceso a la marca seleccionada en ${que}.`
          : interno.success && interno.data.mensaje
            ? interno.data.mensaje
            : `No tenés permiso para ${que}.`;
    return new CargaInicialApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new CargaInicialApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new CargaInicialApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

/** fetch + validación Zod de la respuesta. `que` completa los mensajes de permiso. */
async function pedir<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>,
  que: string
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new CargaInicialApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new CargaInicialApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

function conMarca(url: string, marca: string): string {
  if (marca === "todas") return url;
  return `${url}?${new URLSearchParams({ marca }).toString()}`;
}

/* ---------------- Lectura de la foto ---------------- */

/** Resumen (agregado marca · curva · grupo · temporada + archivos) para la marca global. */
export function useResumenCI() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<ResumenCIResponse>({
    queryKey: cargaInicialKeys.resumen(marca),
    queryFn: ({ signal }) =>
      pedir(
        conMarca(CARGA_INICIAL_API.resumen, marca),
        { method: "GET", signal },
        ResumenCIResponseSchema,
        "ver Status Carga Inicial · Resumen"
      ),
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/** Colecciones (agregado por colección · marca · curva · grupo · temporada) para la marca global. */
export function useColeccionesCI() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<ColeccionesResponse>({
    queryKey: cargaInicialKeys.colecciones(marca),
    queryFn: ({ signal }) =>
      pedir(
        conMarca(CARGA_INICIAL_API.colecciones, marca),
        { method: "GET", signal },
        ColeccionesResponseSchema,
        "ver Status Carga Inicial · Colecciones"
      ),
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Plan y temporada ---------------- */

export function usePlanCI() {
  return useQuery<PlanCIResponse>({
    queryKey: cargaInicialKeys.plan(),
    queryFn: ({ signal }) =>
      pedir(CARGA_INICIAL_API.plan, { method: "GET", signal }, PlanCIResponseSchema, "ver el plan"),
    staleTime: STALE_CONFIG,
    retry: reintentar,
  });
}

export function useGuardarPlanCI() {
  const qc = useQueryClient();
  return useMutation<PlanCIResponse, CargaInicialApiError, PlanCI>({
    mutationFn: (plan) =>
      pedir(
        CARGA_INICIAL_API.plan,
        { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(plan) },
        PlanCIResponseSchema,
        "modificar el plan"
      ),
    onSuccess: (data) => {
      qc.setQueryData(cargaInicialKeys.plan(), data);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: cargaInicialKeys.plan() });
      // Avance Plan depende del plan y de la temporada.
      void qc.invalidateQueries({ queryKey: avanceKeys.carga_inicial() });
    },
  });
}

export function useGuardarTemporadaCI() {
  const qc = useQueryClient();
  return useMutation<PlanCIResponse, CargaInicialApiError, TemporadaPlan>({
    mutationFn: (temporada) =>
      pedir(
        CARGA_INICIAL_API.temporada,
        { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ temporada }) },
        PlanCIResponseSchema,
        "modificar la temporada de seguimiento"
      ),
    onSuccess: (data) => {
      qc.setQueryData(cargaInicialKeys.plan(), data);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: cargaInicialKeys.plan() });
      // Avance Plan depende del plan y de la temporada.
      void qc.invalidateQueries({ queryKey: avanceKeys.carga_inicial() });
    },
  });
}

/* ---------------- Artículos master por colección ---------------- */

export function useArticulosMaster() {
  return useQuery<ArticulosMasterResponse>({
    queryKey: cargaInicialKeys.articulos(),
    queryFn: ({ signal }) =>
      pedir(
        CARGA_INICIAL_API.articulos,
        { method: "GET", signal },
        ArticulosMasterResponseSchema,
        "ver los artículos master"
      ),
    staleTime: STALE_CONFIG,
    retry: reintentar,
  });
}

function invalidarArticulos(qc: ReturnType<typeof useQueryClient>): void {
  void qc.invalidateQueries({ queryKey: cargaInicialKeys.articulos() });
  void qc.invalidateQueries({ queryKey: COLECCIONES_CI });
}

export function useAgregarArticulos() {
  const qc = useQueryClient();
  return useMutation<{ agregados: number }, CargaInicialApiError, AgregarArticulosBody>({
    mutationFn: (body) =>
      pedir(
        CARGA_INICIAL_API.articulos,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        AgregarArticulosResponseSchema,
        "agregar artículos master"
      ),
    onSettled: () => invalidarArticulos(qc),
  });
}

export function useBorrarColeccion() {
  const qc = useQueryClient();
  return useMutation<{ borrados: number }, CargaInicialApiError, string>({
    mutationFn: (observacion) =>
      pedir(
        `${CARGA_INICIAL_API.articulos}?${new URLSearchParams({ observacion }).toString()}`,
        { method: "DELETE" },
        BorrarColeccionResponseSchema,
        "borrar colecciones"
      ),
    onSettled: () => invalidarArticulos(qc),
  });
}

/* ---------------- Pedidos ---------------- */

/** Borra todas las líneas de un pedido ("archivo"). Invalida Resumen y Colecciones. */
export function useBorrarPedidoCI() {
  const qc = useQueryClient();
  return useMutation<{ borradas: number }, CargaInicialApiError, string>({
    mutationFn: (numero) =>
      pedir(
        `${CARGA_INICIAL_API.pedidos}?${new URLSearchParams({ numero }).toString()}`,
        { method: "DELETE" },
        BorrarPedidoResponseSchema,
        "borrar pedidos de Carga Inicial"
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: DATOS_CI });
    },
  });
}
