// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { llamarRpc } from "@/lib/maestros/supabase";
import {
  disponiblesDeStock,
  formTransferirSku,
  paDeRespuesta,
  paginaDePallets,
  ptsDelSku,
  resultadoDeTransferencia,
} from "@/lib/precios/logica";
import { abrirSesionWms, endpointStockPallet, WmsError, type SesionWms } from "@/lib/wms/cliente";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  ErrorPreciosSchema,
  MAX_HISTORIAL_PRECIOS,
  PERMISO_PRECIOS,
  type HistorialPreciosResponse,
  type PaDestinoResponse,
  type PtDisponible,
  type ResultadoTransferencia,
  type SkuValidado,
  type TransferirPreciosResponse,
  type ValidarPreciosResponse,
} from "@/schemas/precios/precios";

/**
 * Servidor de Precios (contrato src/schemas/precios/precios.ts, migración 20261221191935_precios.sql).
 *  - WMS con el usuario del tablero: lecturas con reintentos; `wms/transferir_sku` un solo intento por SKU.
 *  - El registro de cada transferencia va por la RPC `precios_registrar_transferencias` (RLS con el permiso).
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;
const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

/** SKU consultados a la vez al validar (cada uno hace 1 + N lecturas al WMS). */
const SKU_EN_PARALELO = 4;
/**
 * Contenedores por página al buscar un SKU. El WMS no deja ordenar (devuelve del más viejo al más nuevo), así que
 * hay que traerlos todos para saber cuál es la PT más nueva. Verificado: limit=1000 funciona (66 filas en ~4 s).
 */
const LIMITE_PALLETS = 1000;
/** Tope de páginas por SKU (5.000 contenedores). */
const MAX_PAGINAS = 5;

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorPreciosSchema>;
type CodigoError = CuerpoError["error"];

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  WMS: 502,
  ERROR: 500,
};

export class ErrorPrecios extends Error {
  constructor(
    readonly codigo: Exclude<CodigoError, "NO_AUTENTICADO" | "ERROR">,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorPrecios";
  }
}

export function responderErrorPrecios(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>({ error, mensaje }, { status: STATUS[error], headers: SIN_CACHE });
}

export const sinPermisoPrecios = (): Response =>
  responderErrorPrecios("SIN_PERMISO", "No tenés permiso para usar Precios.");

export function responderExcepcionPrecios(contexto: string, err: unknown): Response {
  if (err instanceof ErrorPrecios) return responderErrorPrecios(err.codigo, err.message);
  if (err instanceof WmsError) {
    console.error(`[precios] ${contexto} (WMS):`, err.message);
    return responderErrorPrecios("WMS", err.message);
  }
  console.error(`[precios] ${contexto}:`, err);
  return responderErrorPrecios("ERROR", MENSAJE_INTERNO);
}

export function responderValidadoPrecios<S extends z.ZodType>(contexto: string, schema: S, cuerpo: z.input<S>): Response {
  const r = schema.safeParse(cuerpo);
  if (!r.success) {
    console.error(`[precios] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(r.error));
    return responderErrorPrecios("ERROR", "Los datos leídos no cumplen el contrato esperado.");
  }
  return NextResponse.json(r.data, { status: 200, headers: SIN_CACHE });
}

export async function leerCuerpoPrecios<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; valor: z.output<S> } | { ok: false; respuesta: Response }> {
  let json: unknown;
  try {
    json = (await req.json()) as unknown;
  } catch {
    return { ok: false, respuesta: responderErrorPrecios("INVALIDO", "El cuerpo no es JSON válido.") };
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    return { ok: false, respuesta: responderErrorPrecios("INVALIDO", r.error.issues[0]?.message ?? "Datos inválidos.") };
  }
  return { ok: true, valor: r.data };
}

/** Admin o `precios.transferir` en alguna marca (mismo criterio que `tiene_permiso_alguna` en SQL). */
export const puedeUsarPrecios = (sesion: Sesion): boolean => sesion.esAdmin || puede(sesion, PERMISO_PRECIOS);

/* ---------------- Utilidades ---------------- */

/** map con concurrencia limitada, conservando el orden. */
async function mapLimitado<T, R>(items: readonly T[], limite: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let siguiente = 0;
  const trabajar = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      out[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajar));
  return out;
}

const mensajeDe = (err: unknown): string =>
  err instanceof WmsError ? err.message : err instanceof Error ? err.message : "Error desconocido.";

/* ---------------- Validar ---------------- */

async function validarSku(sesion: SesionWms, sku: string, cantidad: number): Promise<SkuValidado> {
  try {
    const filas: unknown[] = [];
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      const { filas: lote, total } = paginaDePallets(
        await sesion.getJson(
          "pallet/find_by_paginated",
          new URLSearchParams({
            sku,
            tipo: "PT",
            page: String(pagina),
            start: String((pagina - 1) * LIMITE_PALLETS),
            limit: String(LIMITE_PALLETS),
          }),
        ),
      );
      filas.push(...lote);
      if (lote.length < LIMITE_PALLETS || filas.length >= total) break;
    }
    // De la más nueva a la más vieja: la primera con stock del SKU es la elegida.
    for (const pt of ptsDelSku(filas)) {
      const disponibles = disponiblesDeStock(
        await sesion.getJson(endpointStockPallet(pt.palletId), new URLSearchParams()),
        sku,
      );
      if (disponibles > 0) {
        const elegida: PtDisponible = { ...pt, disponibles };
        return { sku, cantidad, resultado: "ok", pts: [elegida], mensaje: null };
      }
    }
    return { sku, cantidad, resultado: "sin_pt", pts: [], mensaje: null };
  } catch (err) {
    if (err instanceof WmsError && err.codigo === "WMS_LOGIN") throw err;
    return { sku, cantidad, resultado: "error", pts: [], mensaje: mensajeDe(err) };
  }
}

export async function validarSkus(items: readonly { sku: string; cantidad: number }[]): Promise<ValidarPreciosResponse> {
  const sesion = await abrirSesionWms("tablero");
  const validados = await mapLimitado(items, SKU_EN_PARALELO, (i) => validarSku(sesion, i.sku, i.cantidad));
  return { items: validados, validadoEn: new Date().toISOString() };
}

/* ---------------- PA de destino ---------------- */

async function leerPa(sesion: SesionWms, numero: string): Promise<PaDestinoResponse> {
  const pa = paDeRespuesta(
    await sesion.getJson("pallet/find_by_paginated", new URLSearchParams({ numero, page: "1", start: "0", limit: "25" })),
    numero,
  );
  if (!pa) throw new ErrorPrecios("NO_ENCONTRADO", `El contenedor ${numero} no existe en el WMS.`);
  return pa;
}

export async function buscarPa(numero: string): Promise<PaDestinoResponse> {
  return leerPa(await abrirSesionWms("tablero"), numero);
}

/* ---------------- Transferir ---------------- */

export async function transferir(
  supabase: SupabaseClient,
  pa: string,
  items: readonly { sku: string; pt: string; cantidad: number }[],
): Promise<TransferirPreciosResponse> {
  const sesion = await abrirSesionWms("tablero");
  const destino = await leerPa(sesion, pa);
  if (!destino.esPa) {
    throw new ErrorPrecios("INVALIDO", `${pa} no es un contenedor PA (es ${destino.tipo ?? "de tipo desconocido"}).`);
  }

  // En orden y de a uno: cada llamada mueve stock y nunca se reintenta. Si una falla, se sigue con las demás.
  const resultados: ResultadoTransferencia[] = [];
  for (const item of items) {
    try {
      const r = resultadoDeTransferencia(await sesion.escribirForm("wms/transferir_sku", formTransferirSku(item, pa)));
      resultados.push({ ...item, ...r });
    } catch (err) {
      if (err instanceof WmsError && err.codigo === "WMS_LOGIN") {
        // Sesión caída: esta y las que faltan no se hicieron.
        for (const resto of items.slice(resultados.length)) {
          resultados.push({ ...resto, ok: false, mensaje: "No se hizo: la sesión del WMS se cerró." });
        }
        break;
      }
      // Timeout o red: no se sabe si el WMS la hizo. Se marca como fallida con aviso para revisar.
      resultados.push({ ...item, ok: false, mensaje: `${mensajeDe(err)} Revisá en el WMS si se hizo antes de repetirla.` });
    }
  }

  let registrado = true;
  try {
    await llamarRpc(supabase, "precios_registrar_transferencias", { p: { pa, resultados } });
  } catch (err) {
    registrado = false;
    console.error("[precios] registrar transferencias:", err);
  }

  const okas = resultados.filter((r) => r.ok);
  return {
    pa,
    resultados,
    transferidas: okas.length,
    fallidas: resultados.length - okas.length,
    unidades: okas.reduce((s, r) => s + r.cantidad, 0),
    registrado,
  };
}

/* ---------------- Historial ---------------- */

const FilaSchema = z.object({
  id: z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]),
  sku: z.string(),
  pt: z.string(),
  pa: z.string(),
  cantidad: z.number().int(),
  ok: z.boolean(),
  mensaje: z.string().nullable(),
  creado_por_email: z.string().nullable(),
  creado_en: z.string(),
});

export async function leerHistorial(supabase: SupabaseClient): Promise<HistorialPreciosResponse> {
  const { data, error } = await supabase
    .from("precios_transferencias")
    .select("id, sku, pt, pa, cantidad, ok, mensaje, creado_por_email, creado_en")
    .order("creado_en", { ascending: false })
    .limit(MAX_HISTORIAL_PRECIOS);
  if (error) throw new Error(`precios_transferencias: ${error.message}`);
  const filas = z.array(FilaSchema).parse(data ?? []);
  return {
    transferencias: filas.map((f) => ({
      id: f.id,
      sku: f.sku,
      pt: f.pt,
      pa: f.pa,
      cantidad: f.cantidad,
      ok: f.ok,
      mensaje: f.mensaje,
      creadoPor: f.creado_por_email,
      creadoEn: new Date(f.creado_en).toISOString(),
    })),
  };
}
