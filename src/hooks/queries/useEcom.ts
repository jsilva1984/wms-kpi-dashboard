"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  ECOM_API,
  PendientesEcomResponseSchema,
  PorFechaEcomResponseSchema,
  PorPedidosEcomResponseSchema,
  ResumenEcomCanalResponseSchema,
  ResumenEcomResponseSchema,
  ecomKeys,
  type FiltrosResumenEcom,
  type ResumenEcomCanalResponse,
} from "@/schemas/ecom/ecom";

/** Los datos solo cambian al "Actualizar desde WMS", que invalida ["datos","ecom"]. */
const STALE_TIME = 5 * 60_000;

/* ---------------- Error tipado ---------------- */

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

/**
 * Error de /api/ecom/*. Extiende `NoEcomApiError` para que los componentes compartidos
 * (`ErrorCarga`) reconozcan el 403 ("Sin acceso") sin cambios.
 */
export class EcomApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "EcomApiError";
  }
}

async function errorDeRespuesta(res: Response): Promise<EcomApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new EcomApiError(
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : codigo === "MARCA_NO_PERMITIDA"
          ? "No tenés acceso a la marca seleccionada en este submódulo."
          : "No tenés permiso para ver este submódulo.",
      codigo,
      res.status
    );
  }
  const interno = ErrorInternoSchema.safeParse(json);
  if (interno.success) {
    return new EcomApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new EcomApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function ecomFetch<S extends z.ZodType>(
  url: string,
  schema: S,
  signal: AbortSignal
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new EcomApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res);

  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new EcomApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/** No reintentar errores 4xx (permisos, validación); el resto hasta 2 veces. */
function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- Query string ---------------- */

function conQuery(base: string, params: URLSearchParams): string {
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}

/** `?marca=<id>` solo si el selector global no está en "todas". */
function paramsMarca(marca: string): URLSearchParams {
  const p = new URLSearchParams();
  if (marca !== "todas") p.set("marca", marca);
  return p;
}

function agregarFiltrosResumen(p: URLSearchParams, f: FiltrosResumenEcom): URLSearchParams {
  if (f.desde) p.set("desde", f.desde);
  if (f.hasta) p.set("hasta", f.hasta);
  if (f.incluirTodos) p.set("incluirTodos", "1");
  return p;
}

/* ---------------- Hooks ---------------- */

/** GET /api/ecom/resumen con los filtros de la pantalla (mantiene los datos previos al cambiar filtros). */
export function useResumenEcom(filtros: FiltrosResumenEcom) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: ecomKeys.resumen(marca, filtros),
    queryFn: ({ signal }) =>
      ecomFetch(
        conQuery(ECOM_API.resumen, agregarFiltrosResumen(paramsMarca(marca), filtros)),
        ResumenEcomResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/** Desglose por canal (MELI / INTRALOG) de una marca, con los filtros del Resumen. Solo corre con `marcaId`. */
export function useResumenEcomCanal(marcaId: string | null, filtros: FiltrosResumenEcom) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<ResumenEcomCanalResponse>({
    queryKey: ecomKeys.resumenCanal(marca, marcaId ?? "", filtros),
    queryFn: ({ signal }) => {
      // `marca` acá es la marca a desglosar (si el selector tiene una, coincide con ella).
      const p = new URLSearchParams();
      p.set("marca", marcaId ?? "");
      return ecomFetch(
        conQuery(ECOM_API.resumenCanal, agregarFiltrosResumen(p, filtros)),
        ResumenEcomCanalResponseSchema,
        signal
      );
    },
    enabled: marcaId !== null,
    staleTime: STALE_TIME,
    retry: reintentar,
    // Al cambiar filtros se ven los canales anteriores hasta que llegan los nuevos (misma marca).
    placeholderData: (
      previo: ResumenEcomCanalResponse | undefined
    ): ResumenEcomCanalResponse | undefined =>
      previo && previo.marcaId === marcaId ? previo : undefined,
  });
}

/** Filas contables agregadas por (fecha, marca, canal); el filtrado es en el navegador. */
export function usePorFechaEcom() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: ecomKeys.porFecha(marca),
    queryFn: ({ signal }) =>
      ecomFetch(conQuery(ECOM_API.porFecha, paramsMarca(marca)), PorFechaEcomResponseSchema, signal),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Una fila por pedido contable + `puedeExportar`; el filtrado es en el navegador. */
export function usePorPedidosEcom() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: ecomKeys.porPedidos(marca),
    queryFn: ({ signal }) =>
      ecomFetch(
        conQuery(ECOM_API.porPedidos, paramsMarca(marca)),
        PorPedidosEcomResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/**
 * Endpoint y key de Pendientes. No están en `ECOM_API`/`ecomKeys` del contrato; la key cuelga
 * de ["datos","ecom"] para que "Actualizar desde WMS" la invalide igual que al resto.
 */
const API_PENDIENTES_ECOM = "/api/ecom/pendientes";
const pendientesEcomKey = (marca: string) => [...ecomKeys.todo, "pendientes", marca] as const;

/** Pedidos Ecom frenados por etapa (planificar / pickear / separar) + `hoy` + `puedeExportar`. */
export function usePendientesEcom() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: pendientesEcomKey(marca),
    queryFn: ({ signal }) =>
      ecomFetch(
        conQuery(API_PENDIENTES_ECOM, paramsMarca(marca)),
        PendientesEcomResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}
