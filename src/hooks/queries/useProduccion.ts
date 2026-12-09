"use client";

import { useCallback, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { IngestaApiError } from "@/hooks/queries/useIngesta";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  EjecucionSchema,
  IngestaErrorSchema,
  ingestaKeys,
  type Ejecucion,
} from "@/schemas/ingesta/ingesta";
import {
  DIAS_MAX_IMPORTAR,
  DIAS_MAX_POR_IMPORTACION,
  PRODUCCION_API,
  RangoProduccionSchema,
  ResumenProduccionResponseSchema,
  produccionKeys,
  type FiltrosProduccion,
  type RangoProduccion,
  type ResumenProduccionResponse,
} from "@/schemas/produccion/produccion";

/** Los datos solo cambian al actualizar / importar, que invalidan ["datos","produccion"]. */
const STALE_TIME = 5 * 60_000;

/* ---------------- Error tipado (lectura) ---------------- */

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

/**
 * Error de /api/produccion/*. Extiende `NoEcomApiError` para que `ErrorCarga`
 * reconozca el 403 ("Sin acceso") sin cambios.
 */
export class ProduccionApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "ProduccionApiError";
  }
}

async function errorDeLectura(res: Response): Promise<ProduccionApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new ProduccionApiError(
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
    return new ProduccionApiError(
      interno.data.mensaje ?? `El servidor respondió ${res.status}.`,
      interno.data.error,
      res.status
    );
  }
  return new ProduccionApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function fetchResumen(url: string, signal: AbortSignal): Promise<ResumenProduccionResponse> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ProduccionApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeLectura(res);

  const json: unknown = await res.json().catch(() => null);
  const parsed = ResumenProduccionResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new ProduccionApiError(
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

/* ---------------- Resumen (§8.2) ---------------- */

/** GET /api/produccion/resumen. `filtros` vacío = todo el histórico. */
export function useResumenProduccion(filtros: FiltrosProduccion) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery({
    queryKey: produccionKeys.resumen(marca, filtros),
    queryFn: ({ signal }) => {
      const p = new URLSearchParams();
      if (marca !== "todas") p.set("marca", marca);
      if (filtros.desde) p.set("desde", filtros.desde);
      if (filtros.hasta) p.set("hasta", filtros.hasta);
      const q = p.toString();
      return fetchResumen(q ? `${PRODUCCION_API.resumen}?${q}` : PRODUCCION_API.resumen, signal);
    },
    staleTime: STALE_TIME,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/* ---------------- Rangos de fechas (UTC puro, sin corrimiento de zona) ---------------- */

const DIA_MS = 86_400_000;

function aMs(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1);
}

function aIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Días inclusivos entre `desde` y `hasta` (ISO). */
export function diasEnRango(desde: string, hasta: string): number {
  return Math.round((aMs(hasta) - aMs(desde)) / DIA_MS) + 1;
}

/** Parte [desde, hasta] en tramos consecutivos de hasta `maxDias` días. */
export function partirRango(
  rango: RangoProduccion,
  maxDias: number = DIAS_MAX_POR_IMPORTACION
): RangoProduccion[] {
  const tramos: RangoProduccion[] = [];
  const fin = aMs(rango.hasta);
  let inicio = aMs(rango.desde);
  while (inicio <= fin) {
    const finTramo = Math.min(fin, inicio + (maxDias - 1) * DIA_MS);
    tramos.push({ desde: aIso(inicio), hasta: aIso(finTramo) });
    inicio = finTramo + DIA_MS;
  }
  return tramos;
}

/* ---------------- Importar (POST por tramos, en secuencia) ---------------- */

export type ProgresoImportacion = {
  /** Tramo en curso (1-based); al terminar OK = totalTramos. */
  tramoActual: number;
  totalTramos: number;
  /** Tramo que se está leyendo (o el que falló). */
  tramo: RangoProduccion | null;
  /** Tramos confirmados OK. */
  tramosCompletados: number;
  /** Filas confirmadas acumuladas de los tramos OK. */
  filas: number;
  /** Unión de `sellersDesconocidos` de los tramos OK. */
  sellersDesconocidos: string[];
};

export type ResultadoImportacion = {
  rango: RangoProduccion;
  totalTramos: number;
  filas: number;
  sellersDesconocidos: string[];
  ejecuciones: Ejecucion[];
};

const importarMutationKey = ["ingesta", "produccion", "importar"] as const;

function totalFilas(e: Ejecucion): number {
  return Object.values(e.filas).reduce((a, b) => a + b, 0);
}

async function postTramo(tramo: RangoProduccion): Promise<Ejecucion> {
  let res: Response;
  try {
    res = await fetch(PRODUCCION_API.ingesta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(tramo),
      cache: "no-store",
    });
  } catch {
    throw new IngestaApiError("No se pudo conectar con el servidor.", null, 0);
  }

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = IngestaErrorSchema.safeParse(json);
    if (err.success) {
      throw new IngestaApiError(
        err.data.mensaje,
        err.data.error,
        res.status,
        err.data.reintentarEnSeg
      );
    }
    throw new IngestaApiError(`El servidor respondió ${res.status}.`, null, res.status);
  }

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
      parsed.data.error ?? "La importación del tramo terminó con error.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/**
 * Importa [desde, hasta] (≤ DIAS_MAX_IMPORTAR días) desde el WMS: un POST por tramo
 * de hasta DIAS_MAX_POR_IMPORTACION días, en secuencia; se detiene en el primer error
 * (los tramos ya confirmados quedan cargados). Expone `progreso` para la barra.
 */
export function useImportarProduccion() {
  const qc = useQueryClient();
  const [progreso, setProgreso] = useState<ProgresoImportacion | null>(null);

  const mutacion = useMutation<ResultadoImportacion, IngestaApiError, RangoProduccion>({
    mutationKey: importarMutationKey,
    mutationFn: async (entrada) => {
      const val = RangoProduccionSchema.safeParse(entrada);
      if (!val.success) {
        throw new IngestaApiError(
          val.error.issues[0]?.message ?? "Rango de fechas inválido.",
          null,
          0
        );
      }
      const rango = val.data;
      if (diasEnRango(rango.desde, rango.hasta) > DIAS_MAX_IMPORTAR) {
        throw new IngestaApiError(
          `El rango no puede superar ${DIAS_MAX_IMPORTAR} días.`,
          null,
          0
        );
      }

      const tramos = partirRango(rango);
      const ejecuciones: Ejecucion[] = [];
      const sellers = new Set<string>();
      let filas = 0;

      for (const [i, tramo] of tramos.entries()) {
        setProgreso({
          tramoActual: i + 1,
          totalTramos: tramos.length,
          tramo,
          tramosCompletados: i,
          filas,
          sellersDesconocidos: [...sellers],
        });
        // Que la barra de estado vea la ejecución en curso enseguida.
        void qc.invalidateQueries({ queryKey: ingestaKeys.estado("produccion") });

        const e = await postTramo(tramo);
        ejecuciones.push(e);
        filas += totalFilas(e);
        for (const s of e.sellersDesconocidos) sellers.add(s);

        setProgreso({
          tramoActual: i + 1,
          totalTramos: tramos.length,
          tramo,
          tramosCompletados: i + 1,
          filas,
          sellersDesconocidos: [...sellers],
        });
      }

      return {
        rango,
        totalTramos: tramos.length,
        filas,
        sellersDesconocidos: [...sellers],
        ejecuciones,
      };
    },
    onSettled: () => {
      // Aun con error, los tramos confirmados ya reemplazaron datos.
      void qc.invalidateQueries({ queryKey: produccionKeys.todo });
      void qc.invalidateQueries({ queryKey: ingestaKeys.estado("produccion") });
    },
  });

  const { reset: resetMutacion } = mutacion;
  const reset = useCallback(() => {
    resetMutacion();
    setProgreso(null);
  }, [resetMutacion]);

  return { ...mutacion, reset, progreso };
}
