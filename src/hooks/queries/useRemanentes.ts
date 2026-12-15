"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import { avanceKeys } from "@/schemas/avance/avance";
import {
  AgregarManualesResponseSchema,
  BorrarPedidoRemResponseSchema,
  ManualesResponseSchema,
  PlanRemResponseSchema,
  REMANENTES_API,
  remanentesKeys,
  ResumenRemResponseSchema,
  type AgregarManualesBody,
  type ManualesResponse,
  type PlanRem,
  type PlanRemResponse,
  type ResumenRemResponse,
} from "@/schemas/remanentes/remanentes";

/** La foto solo cambia al "Actualizar" (o al ocultar/borrar), que invalidan ["datos","remanentes"]. */
const STALE_DATOS = 5 * 60_000;
/** Plan y archivos manuales solo cambian desde Carga Datos (que invalida al guardar). */
const STALE_CONFIG = 2 * 60_000;

const DATOS_REM = ["datos", "remanentes"] as const;

const OkSchema = z.object({ ok: z.literal(true) });

/* ---------------- Errores ---------------- */

/**
 * Error de /api/remanentes/*. Extiende NoEcomApiError para reusar `ErrorCarga`
 * (403 → "Sin acceso"). `message` es el `mensaje` del servidor cuando lo hay.
 */
export class RemanentesApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "RemanentesApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeRespuesta(res: Response, que: string): Promise<RemanentesApiError> {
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
    return new RemanentesApiError(mensaje, codigo, res.status);
  }
  if (interno.success) {
    return new RemanentesApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new RemanentesApiError(`El servidor respondió ${res.status}.`, null, res.status);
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
    throw new RemanentesApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res, que);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new RemanentesApiError(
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

/* ---------------- Resumen ---------------- */

/** Resumen (agregado marca · archivo · grupo · temporada + ocultos) para la marca global. */
export function useResumenRem() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<ResumenRemResponse>({
    queryKey: remanentesKeys.resumen(marca),
    queryFn: ({ signal }) =>
      pedir(
        conMarca(REMANENTES_API.resumen, marca),
        { method: "GET", signal },
        ResumenRemResponseSchema,
        "ver Status Remanentes · Resumen"
      ),
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Ocultos ---------------- */

export function useOcultarArchivo() {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, RemanentesApiError, string>({
    mutationFn: (archivo) =>
      pedir(
        REMANENTES_API.ocultos,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ archivo }) },
        OkSchema,
        "ocultar archivos de Remanentes"
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: DATOS_REM });
    },
  });
}

export function useMostrarArchivo() {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, RemanentesApiError, string>({
    mutationFn: (archivo) =>
      pedir(
        REMANENTES_API.ocultos,
        { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify({ archivo }) },
        OkSchema,
        "mostrar archivos de Remanentes"
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: DATOS_REM });
    },
  });
}

/* ---------------- Pedidos ---------------- */

/** Borra todas las líneas de un pedido ("archivo"). Invalida la foto de Remanentes. */
export function useBorrarPedidoRem() {
  const qc = useQueryClient();
  return useMutation<{ borradas: number }, RemanentesApiError, string>({
    mutationFn: (numero) =>
      pedir(
        `${REMANENTES_API.pedidos}?${new URLSearchParams({ numero }).toString()}`,
        { method: "DELETE" },
        BorrarPedidoRemResponseSchema,
        "borrar archivos de Remanentes"
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: DATOS_REM });
    },
  });
}

/* ---------------- Archivos manuales ---------------- */

export function useManualesRem() {
  return useQuery<ManualesResponse>({
    queryKey: remanentesKeys.manuales(),
    queryFn: ({ signal }) =>
      pedir(
        REMANENTES_API.manuales,
        { method: "GET", signal },
        ManualesResponseSchema,
        "ver los archivos manuales de Remanentes"
      ),
    staleTime: STALE_CONFIG,
    retry: reintentar,
  });
}

function invalidarManuales(qc: ReturnType<typeof useQueryClient>): void {
  void qc.invalidateQueries({ queryKey: remanentesKeys.manuales() });
  void qc.invalidateQueries({ queryKey: DATOS_REM });
}

export function useAgregarManuales() {
  const qc = useQueryClient();
  return useMutation<{ agregados: number }, RemanentesApiError, AgregarManualesBody>({
    mutationFn: (body) =>
      pedir(
        REMANENTES_API.manuales,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        AgregarManualesResponseSchema,
        "agregar archivos manuales"
      ),
    onSettled: () => invalidarManuales(qc),
  });
}

export function useQuitarManual() {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, RemanentesApiError, number>({
    mutationFn: (id) =>
      pedir(
        `${REMANENTES_API.manuales}?${new URLSearchParams({ id: String(id) }).toString()}`,
        { method: "DELETE" },
        OkSchema,
        "quitar archivos manuales"
      ),
    onSettled: () => invalidarManuales(qc),
  });
}

/* ---------------- Plan ---------------- */

export function usePlanRem() {
  return useQuery<PlanRemResponse>({
    queryKey: remanentesKeys.plan(),
    queryFn: ({ signal }) =>
      pedir(REMANENTES_API.plan, { method: "GET", signal }, PlanRemResponseSchema, "ver el plan de Remanentes"),
    staleTime: STALE_CONFIG,
    retry: reintentar,
  });
}

export function useGuardarPlanRem() {
  const qc = useQueryClient();
  return useMutation<PlanRemResponse, RemanentesApiError, PlanRem>({
    mutationFn: (plan) =>
      pedir(
        REMANENTES_API.plan,
        { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(plan) },
        PlanRemResponseSchema,
        "modificar el plan de Remanentes"
      ),
    onSuccess: (data) => {
      qc.setQueryData(remanentesKeys.plan(), data);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: remanentesKeys.plan() });
      // Avance Plan depende del plan (fechas, proceso inicial y target).
      void qc.invalidateQueries({ queryKey: avanceKeys.remanentes() });
    },
  });
}
