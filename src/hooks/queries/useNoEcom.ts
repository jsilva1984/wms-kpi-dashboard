"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  DemandaSemanalResponseSchema,
  NOECOM_API,
  PedidoGruposResponseSchema,
  PorClientesResponseSchema,
  PorFechaResponseSchema,
  PorPedidosResponseSchema,
  ResumenCanalResponseSchema,
  ResumenResponseSchema,
  noecomKeys,
  type FiltrosResumen,
  type ResumenCanalResponse,
} from "@/schemas/noecom/noecom";

/** Los datos solo cambian al "Actualizar desde WMS", que invalida ["datos","noecom"]. */
const STALE_TIME = 5 * 60_000;

/* ---------------- Error tipado ---------------- */

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

/** Error de /api/noecom/*. `sinAcceso` = 403 (sin permiso del submódulo o marca no permitida). */
export class NoEcomApiError extends Error {
  readonly status: number;
  readonly codigo: string | null;

  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje);
    this.name = "NoEcomApiError";
    this.codigo = codigo;
    this.status = status;
  }

  get sinAcceso(): boolean {
    return this.status === 403;
  }
}

async function errorDeRespuesta(res: Response): Promise<NoEcomApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new NoEcomApiError(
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
    return new NoEcomApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new NoEcomApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function noecomFetch<S extends z.ZodType>(
  url: string,
  schema: S,
  signal: AbortSignal
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new NoEcomApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeRespuesta(res);

  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new NoEcomApiError(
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

function agregarFiltrosResumen(p: URLSearchParams, f: FiltrosResumen): URLSearchParams {
  if (f.desde) p.set("desde", f.desde);
  if (f.hasta) p.set("hasta", f.hasta);
  if (f.tipoPedido) p.set("tipoPedido", f.tipoPedido);
  for (const canal of f.canales) p.append("canal", canal);
  if (f.incluirTerminados) p.set("incluirTerminados", "1");
  return p;
}

/* ---------------- Hooks ---------------- */

/** GET /api/noecom/resumen con los filtros de la pantalla (mantiene los datos previos al cambiar filtros). */
export function useResumenNoEcom(filtros: FiltrosResumen) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.resumen(marca, filtros),
    queryFn: ({ signal }) =>
      noecomFetch(
        conQuery(NOECOM_API.resumen, agregarFiltrosResumen(paramsMarca(marca), filtros)),
        ResumenResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/** Desglose por canal de una marca, con los mismos filtros del Resumen. Solo corre con `marcaId`. */
export function useResumenCanal(marcaId: string | null, filtros: FiltrosResumen) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<ResumenCanalResponse>({
    queryKey: noecomKeys.resumenCanal(marca, marcaId ?? "", filtros),
    queryFn: ({ signal }) => {
      // `marca` acá es la marca a desglosar (si el selector tiene una, coincide con ella).
      const p = new URLSearchParams();
      p.set("marca", marcaId ?? "");
      return noecomFetch(
        conQuery(NOECOM_API.resumenCanal, agregarFiltrosResumen(p, filtros)),
        ResumenCanalResponseSchema,
        signal
      );
    },
    enabled: marcaId !== null,
    staleTime: STALE_TIME,
    retry: reintentar,
    // Al cambiar filtros se ven los canales anteriores hasta que llegan los nuevos (misma marca).
    placeholderData: (previo: ResumenCanalResponse | undefined): ResumenCanalResponse | undefined =>
      previo && previo.marcaId === marcaId ? previo : undefined,
  });
}

/** Demanda total por fecha y marca (sin filtros) para el gráfico semanal. */
export function useDemandaSemanal() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.semanal(marca),
    queryFn: ({ signal }) =>
      noecomFetch(
        conQuery(NOECOM_API.semanal, paramsMarca(marca)),
        DemandaSemanalResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Filas agregadas por (fecha, marca, canal, grupo, tipo); el filtrado es en el navegador. */
export function usePorFecha() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.porFecha(marca),
    queryFn: ({ signal }) =>
      noecomFetch(conQuery(NOECOM_API.porFecha, paramsMarca(marca)), PorFechaResponseSchema, signal),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Filas por (pedido, grupo de mercadería) + `puedeExportar`. */
export function usePorPedidos() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.porPedidos(marca),
    queryFn: ({ signal }) =>
      noecomFetch(
        conQuery(NOECOM_API.porPedidos, paramsMarca(marca)),
        PorPedidosResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Detalle por grupo de mercadería de un pedido (sin exclusiones). Solo corre con `pedido`. */
export function usePedidoGrupos(pedido: string | null) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.pedidoGrupos(pedido ?? ""),
    queryFn: ({ signal }) => {
      const p = paramsMarca(marca);
      p.set("pedido", pedido ?? "");
      return noecomFetch(
        conQuery(NOECOM_API.pedidoGrupos, p),
        PedidoGruposResponseSchema,
        signal
      );
    },
    enabled: pedido !== null,
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}

/** Filas por (pedido, tienda, grupo de mercadería) de grupo_tienda_pedidos. */
export function usePorClientes() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: noecomKeys.porClientes(marca),
    queryFn: ({ signal }) =>
      noecomFetch(
        conQuery(NOECOM_API.porClientes, paramsMarca(marca)),
        PorClientesResponseSchema,
        signal
      ),
    staleTime: STALE_TIME,
    retry: reintentar,
  });
}
