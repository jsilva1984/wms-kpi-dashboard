"use client";

import { useCallback, useRef, useState } from "react";
import {
  keepPreviousData,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { IngestaApiError } from "@/hooks/queries/useIngesta";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import { EjecucionSchema, IngestaErrorSchema, type Ejecucion } from "@/schemas/ingesta/ingesta";
import {
  CoberturaResponseSchema,
  ConfigProductividadResponseSchema,
  DatosProductividadResponseSchema,
  DIAS_POR_TRAMO,
  EstadoProductividadResponseSchema,
  PRODUCTIVIDAD_API,
  productividadKeys,
  type CoberturaResponse,
  type ConfigProductividad,
  type ConfigProductividadResponse,
  type DatosProductividadResponse,
  type EstadoProductividadResponse,
  type ImportarExcelBody,
  type TramoProductividad,
} from "@/schemas/productividad/productividad";

const STALE_ESTADO = 30_000;
/** La cobertura solo cambia al actualizar / importar, que invalidan `productividadKeys.all`. */
const STALE_COBERTURA = 5 * 60_000;
const POLL_MS = 2_000;

const actualizarMutationKey = [...productividadKeys.all, "actualizar"] as const;
const importarMutationKey = [...productividadKeys.all, "importar-excel"] as const;

/* ---------------- Errores ---------------- */

/** Error de lectura (/api/productividad/cobertura). Extiende NoEcomApiError para `ErrorCarga`. */
export class ProductividadApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "ProductividadApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeLectura(res: Response): Promise<ProductividadApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new ProductividadApiError(
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : codigo === "MARCA_NO_PERMITIDA"
          ? "No tenés acceso a la marca seleccionada en Productividad del CD."
          : "No tenés permiso para ver Productividad del CD.",
      codigo,
      res.status
    );
  }
  const interno = ErrorInternoSchema.safeParse(json);
  if (interno.success) {
    return new ProductividadApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new ProductividadApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

/** Error de escritura (/api/ingesta/productividad, importar-excel): formato `IngestaError`. */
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

const formatoInesperado = (status: number) =>
  new IngestaApiError("La respuesta del servidor no tiene el formato esperado.", null, status);

async function pedir(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new IngestaApiError("No se pudo conectar con el servidor.", null, 0);
  }
}

/** POST que responde una `Ejecucion`; una ejecución en estado "error" también es error. */
async function postEjecucion(url: string, body: unknown, mensajeError: string): Promise<Ejecucion> {
  const res = await pedir(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorDeIngesta(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = EjecucionSchema.safeParse(json);
  if (!parsed.success) throw formatoInesperado(res.status);
  if (parsed.data.estado === "error") {
    throw new IngestaApiError(parsed.data.error ?? mensajeError, null, res.status);
  }
  return parsed.data;
}

export function filasDeEjecucion(e: Ejecucion): number {
  return Object.values(e.filas).reduce((a, b) => a + b, 0);
}

/* ---------------- Estado ---------------- */

/** GET estado. 403 → `null` (sin permiso: la barra no se muestra). */
async function fetchEstado(signal: AbortSignal): Promise<EstadoProductividadResponse | null> {
  const res = await pedir(PRODUCTIVIDAD_API.estado, { method: "GET", signal });
  if (res.status === 403) return null;
  if (!res.ok) throw await errorDeIngesta(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = EstadoProductividadResponseSchema.safeParse(json);
  if (!parsed.success) throw formatoInesperado(res.status);
  return parsed.data;
}

/**
 * Estado de los días cargados. Nunca lee el WMS. Polling cada 2 s solo mientras hay una
 * ejecución en curso (de cualquier usuario) o una mutación de este cliente.
 */
export function useEstadoProductividad() {
  const mutando = useIsMutating({ mutationKey: productividadKeys.all }) > 0;
  return useQuery({
    queryKey: productividadKeys.estado(),
    queryFn: ({ signal }) => fetchEstado(signal),
    staleTime: STALE_ESTADO,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data === null) return false;
      return mutando || data?.enCurso ? POLL_MS : false;
    },
  });
}

/* ---------------- Cobertura ---------------- */

async function fetchCobertura(url: string, signal: AbortSignal): Promise<CoberturaResponse> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ProductividadApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeLectura(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = CoberturaResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new ProductividadApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  return parsed.data;
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/** GET cobertura (marca × mes) para la marca del selector global. */
export function useCoberturaProductividad() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: productividadKeys.cobertura(marca),
    queryFn: ({ signal }) => {
      const url =
        marca === "todas"
          ? PRODUCTIVIDAD_API.cobertura
          : `${PRODUCTIVIDAD_API.cobertura}?${new URLSearchParams({ marca }).toString()}`;
      return fetchCobertura(url, signal);
    },
    staleTime: STALE_COBERTURA,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Tramos ---------------- */

const DIA_MS = 86_400_000;

function aMs(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1);
}

/** Días inclusivos de un tramo. */
export function diasDeTramo(t: TramoProductividad): number {
  return Math.round((aMs(t.hasta) - aMs(t.desde)) / DIA_MS) + 1;
}

/**
 * Parte una lista de días ISO en tramos de días CONSECUTIVOS de hasta `maxDias`.
 * Ordena y quita repetidos; un hueco siempre corta el tramo.
 */
export function partirEnTramos(
  dias: readonly string[],
  maxDias: number = DIAS_POR_TRAMO
): TramoProductividad[] {
  const orden = [...new Set(dias)].sort();
  const tramos: TramoProductividad[] = [];
  let actual: { desde: string; hasta: string; n: number } | null = null;
  for (const dia of orden) {
    if (actual && actual.n < maxDias && aMs(dia) - aMs(actual.hasta) === DIA_MS) {
      actual.hasta = dia;
      actual.n++;
      continue;
    }
    if (actual) tramos.push({ desde: actual.desde, hasta: actual.hasta });
    actual = { desde: dia, hasta: dia, n: 1 };
  }
  if (actual) tramos.push({ desde: actual.desde, hasta: actual.hasta });
  return tramos;
}

/* ---------------- Actualizar (POST por tramo, en secuencia) ---------------- */

export type ProgresoProductividad = {
  /** Tramo en curso (1-based). */
  tramo: number;
  totalTramos: number;
  /** Días del tramo en curso. */
  desde: string;
  hasta: string;
  /** Días ya confirmados (tramos OK). */
  diasHechos: number;
  diasTotales: number;
  /** Filas confirmadas acumuladas. */
  filas: number;
  /** `Date.now()` al arrancar la corrida. */
  iniciadoEn: number;
  /** ms transcurridos al confirmar el último tramo OK (0 si todavía ninguno). */
  msHastaUltimoTramo: number;
};

export type ResultadoActualizacion = {
  tramosHechos: number;
  totalTramos: number;
  diasHechos: number;
  diasTotales: number;
  filas: number;
  /** Se detuvo a pedido del usuario antes de terminar. */
  detenido: boolean;
};

/**
 * "Actualizar": recibe los días pendientes, los parte en tramos consecutivos de hasta
 * DIAS_POR_TRAMO y hace un POST por tramo en secuencia. `detener()` corta antes del
 * próximo tramo (el actual termina). Ante un error se detiene; los tramos confirmados quedan.
 * Al terminar (o en error) invalida `productividadKeys.all`.
 */
export function useActualizarProductividad() {
  const qc = useQueryClient();
  const [progreso, setProgreso] = useState<ProgresoProductividad | null>(null);
  const [deteniendo, setDeteniendo] = useState(false);
  const detenerRef = useRef(false);

  const mutacion = useMutation<ResultadoActualizacion, IngestaApiError, readonly string[]>({
    mutationKey: actualizarMutationKey,
    mutationFn: async (pendientes) => {
      detenerRef.current = false;
      setDeteniendo(false);
      const tramos = partirEnTramos(pendientes);
      const diasTotales = tramos.reduce((a, t) => a + diasDeTramo(t), 0);
      const iniciadoEn = Date.now();
      let diasHechos = 0;
      let filas = 0;
      let msHastaUltimoTramo = 0;
      let tramosHechos = 0;

      for (const [i, tramo] of tramos.entries()) {
        if (detenerRef.current) break;
        setProgreso({
          tramo: i + 1,
          totalTramos: tramos.length,
          desde: tramo.desde,
          hasta: tramo.hasta,
          diasHechos,
          diasTotales,
          filas,
          iniciadoEn,
          msHastaUltimoTramo,
        });
        // Que el estado vea la ejecución en curso enseguida.
        setTimeout(() => {
          void qc.invalidateQueries({ queryKey: productividadKeys.estado() });
        }, 500);

        const e = await postEjecucion(
          PRODUCTIVIDAD_API.actualizar,
          tramo,
          "La lectura del tramo terminó con error."
        );
        tramosHechos++;
        diasHechos += diasDeTramo(tramo);
        filas += filasDeEjecucion(e);
        msHastaUltimoTramo = Date.now() - iniciadoEn;
        setProgreso({
          tramo: i + 1,
          totalTramos: tramos.length,
          desde: tramo.desde,
          hasta: tramo.hasta,
          diasHechos,
          diasTotales,
          filas,
          iniciadoEn,
          msHastaUltimoTramo,
        });
      }

      return {
        tramosHechos,
        totalTramos: tramos.length,
        diasHechos,
        diasTotales,
        filas,
        detenido: tramosHechos < tramos.length,
      };
    },
    onSettled: () => {
      detenerRef.current = false;
      setDeteniendo(false);
      // Aun con error, los tramos confirmados ya cargaron días.
      void qc.invalidateQueries({ queryKey: productividadKeys.all });
    },
  });

  const detener = useCallback(() => {
    detenerRef.current = true;
    setDeteniendo(true);
  }, []);

  const { reset: resetMutacion } = mutacion;
  const reset = useCallback(() => {
    resetMutacion();
    setProgreso(null);
  }, [resetMutacion]);

  return { ...mutacion, progreso, detener, deteniendo, reset };
}

/* ---------------- Importar Excel histórico ---------------- */

/** POST del body compacto ya leído en el navegador. Invalida `productividadKeys.all`. */
export function useImportarExcelProductividad() {
  const qc = useQueryClient();
  return useMutation<Ejecucion, IngestaApiError, ImportarExcelBody>({
    mutationKey: importarMutationKey,
    mutationFn: (body) =>
      postEjecucion(PRODUCTIVIDAD_API.importarExcel, body, "La importación terminó con error."),
    onMutate: () => {
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: productividadKeys.estado() });
      }, 500);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: productividadKeys.all });
    },
  });
}

/* ---------------- Análisis (Fases 2 y 3) ---------------- */

/** GET de lectura validado con `schema` (errores → ProductividadApiError, como la cobertura). */
async function fetchLectura<T>(url: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ProductividadApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeLectura(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ProductividadApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

/** Los datos solo cambian al actualizar / importar, que invalidan `productividadKeys.all`. */
const STALE_DATOS = 5 * 60_000;

/**
 * Todas las filas de productividad de las marcas del usuario (o de la marca del selector), en
 * formato compacto. El cálculo de las vistas corre en el navegador sobre estos datos.
 */
export function useDatosProductividad() {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<DatosProductividadResponse>({
    queryKey: productividadKeys.datos(marca),
    queryFn: ({ signal }) => {
      const url =
        marca === "todas"
          ? PRODUCTIVIDAD_API.datos
          : `${PRODUCTIVIDAD_API.datos}?${new URLSearchParams({ marca }).toString()}`;
      return fetchLectura(url, DatosProductividadResponseSchema, signal);
    },
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/** Horario y agrupaciones comunes (iguales para todos los usuarios). */
export function useConfigProductividad() {
  return useQuery<ConfigProductividadResponse>({
    queryKey: productividadKeys.config(),
    queryFn: ({ signal }) => fetchLectura(PRODUCTIVIDAD_API.config, ConfigProductividadResponseSchema, signal),
    staleTime: STALE_DATOS,
    retry: reintentar,
  });
}

/** PUT de la configuración común (permiso productividad.configurar). */
export function useGuardarConfigProductividad() {
  const qc = useQueryClient();
  return useMutation<ConfigProductividadResponse, Error, ConfigProductividad>({
    mutationKey: [...productividadKeys.config(), "guardar"],
    mutationFn: async (config) => {
      const res = await fetch(PRODUCTIVIDAD_API.config, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
        cache: "no-store",
      });
      if (!res.ok) throw await errorDeLectura(res);
      const json: unknown = await res.json().catch(() => null);
      const parsed = ConfigProductividadResponseSchema.safeParse(json);
      if (!parsed.success) {
        throw new ProductividadApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
      }
      return parsed.data;
    },
    onSuccess: (data) => qc.setQueryData(productividadKeys.config(), data),
  });
}
