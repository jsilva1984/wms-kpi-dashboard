"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { datosModuloKey, IngestaApiError } from "@/hooks/queries/useIngesta";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  DESPACHO_API,
  despachoKeys,
  PendientesDespachoResponseSchema,
  type OrigenDespacho,
  type PendientesDespachoResponse,
} from "@/schemas/despacho/despacho";
import {
  EjecucionSchema,
  IngestaErrorSchema,
  ingestaKeys,
  type Ejecucion,
} from "@/schemas/ingesta/ingesta";

/** La foto solo cambia al "Actualizar", que invalida `datosModuloKey("despacho")`. */
const STALE_DATOS = 5 * 60_000;

const actualizarMutationKey = ["ingesta", "despacho", "actualizar"] as const;

const NOMBRE_ORIGEN: Record<OrigenDespacho, string> = {
  clientes: "Pendiente de Despacho · Clientes",
  propios: "Pendiente de Despacho · Propios",
};

/* ---------------- Errores ---------------- */

/** Error de lectura (/api/despacho/*). Extiende NoEcomApiError para reusar `ErrorCarga`. */
export class DespachoApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "DespachoApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeLectura(res: Response, origen: OrigenDespacho): Promise<DespachoApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new DespachoApiError(
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : codigo === "MARCA_NO_PERMITIDA"
          ? `No tenés acceso a la marca seleccionada en ${NOMBRE_ORIGEN[origen]}.`
          : `No tenés permiso para ver ${NOMBRE_ORIGEN[origen]}.`,
      codigo,
      res.status
    );
  }
  const interno = ErrorInternoSchema.safeParse(json);
  if (interno.success) {
    return new DespachoApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new DespachoApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- Lectura ---------------- */

async function fetchPendientes(
  origen: OrigenDespacho,
  marca: string,
  signal: AbortSignal
): Promise<PendientesDespachoResponse> {
  const params = new URLSearchParams({ origen });
  if (marca !== "todas") params.set("marca", marca);
  let res: Response;
  try {
    res = await fetch(`${DESPACHO_API.pendientes}?${params.toString()}`, {
      signal,
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new DespachoApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeLectura(res, origen);
  const json: unknown = await res.json().catch(() => null);
  const parsed = PendientesDespachoResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new DespachoApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/**
 * Cajas pendientes de despacho (foto vigente) del origen, para la marca del selector global.
 * El agregado por cliente y los filtros corren en el navegador sobre estas filas.
 */
export function usePendientesDespacho(origen: OrigenDespacho) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<PendientesDespachoResponse>({
    queryKey: despachoKeys.pendientes(origen, marca),
    queryFn: ({ signal }) => fetchPendientes(origen, marca, signal),
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Actualizar desde el WMS ---------------- */

async function errorDeIngesta(res: Response): Promise<IngestaApiError> {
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

async function postActualizar(): Promise<Ejecucion> {
  let res: Response;
  try {
    res = await fetch(DESPACHO_API.actualizar, { method: "POST", cache: "no-store" });
  } catch {
    throw new IngestaApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeIngesta(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = EjecucionSchema.safeParse(json);
  if (!parsed.success) {
    throw new IngestaApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  if (parsed.data.estado === "error") {
    throw new IngestaApiError(
      parsed.data.error ?? "La actualización terminó con error.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/**
 * Lee del WMS Bandeja comercial + Pre despacho + marca de los contenedores y reemplaza la foto
 * (POST largo, ≈ 1 a 1,5 min). La mutationKey cuelga de ["ingesta","despacho"], así
 * `useEstadoIngesta("despacho")` hace polling mientras corre.
 */
export function useActualizarDespacho() {
  const qc = useQueryClient();
  return useMutation<Ejecucion, IngestaApiError, void>({
    mutationKey: actualizarMutationKey,
    mutationFn: () => postActualizar(),
    onMutate: () => {
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ingestaKeys.estado("despacho") });
      }, 500);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ingestaKeys.estado("despacho") });
      void qc.invalidateQueries({ queryKey: datosModuloKey("despacho") });
    },
  });
}
