// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { guardarPackings, leerPackings, nombrar, puedeGuias } from "@/lib/expedicion/guiasServidor";
import { ErrorSupabase, FILAS_POR_PAGINA, leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { sumarDias } from "@/lib/produccion/calcular";
import { abrirSesionWms, WmsError } from "@/lib/wms/cliente";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  ControlAbiertoSchema,
  ErrorControlSchema,
  FinalizarControlResponseSchema,
  ResultadoControlSchema,
  TipoBultoSchema,
  type AbiertosResponse,
  type Control,
  type Escaneo,
  type EscaneosResponse,
  type FinalizarControlResponse,
  type Lectura,
} from "@/schemas/expedicion/controlBultos";

/**
 * Lógica de servidor de Expedición › Control de Bultos e Histórico de Escaneos (contrato src/schemas/expedicion/controlBultos.ts).
 * Lecturas con el cliente del usuario (RLS); escrituras solo por las RPC `expedicion_control_*`.
 */

/** Pasado esto no se piden más packing lists: deja margen para el último y las RPC dentro de los 120 s de la ruta. */
const LIMITE_PACKING_MS = 80_000;

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorControlSchema>;
type CodigoError = CuerpoError["error"];

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  WMS: 502,
  ERROR: 500,
};

/** Error esperado, con mensaje para el usuario. */
class ErrorControl extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorControl";
    this.codigo = codigo;
  }
}

export function responderErrorControl(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>(
    { error, mensaje },
    { status: STATUS[error], headers: { "Cache-Control": "no-store" } },
  );
}

export const sinPermisoControl = (): Response =>
  responderErrorControl("SIN_PERMISO", "No tenés permiso para usar Control de Bultos.");

/** Errores que levantan las RPC, con el motivo en `detail`. */
function deRpc(err: ErrorSupabase): Response | null {
  const detalle = err.details?.trim();
  if (err.code === "42501") return responderErrorControl("SIN_PERMISO", detalle || "No tenés permiso para esta acción.");
  if (err.code === "22023") return responderErrorControl("INVALIDO", detalle || "Datos inválidos.");
  if (err.code === "P0002") return responderErrorControl("NO_ENCONTRADO", detalle || "No existe el control.");
  if (err.code === "P0001" && err.menciona("CONFLICTO")) {
    return responderErrorControl("CONFLICTO", detalle || "La hoja cambió. Escaneala de nuevo.");
  }
  return null;
}

/** Cualquier excepción → respuesta de error del contrato (inesperadas → 500, logueadas). Del WMS se registra solo el mensaje. */
export function responderExcepcionControl(contexto: string, err: unknown): Response {
  if (err instanceof ErrorControl) return responderErrorControl(err.codigo, err.message);
  if (err instanceof WmsError) {
    console.error(`[expedicion] ${contexto}: ${err.codigo}: ${err.message}`);
    return responderErrorControl("WMS", err.message);
  }
  const respuesta = err instanceof ErrorSupabase ? deRpc(err) : null;
  if (respuesta) return respuesta;
  console.error(`[expedicion] ${contexto}:`, err);
  return responderErrorControl("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

/* ---------------- Permisos ---------------- */

export const puedeControlar = (s: Sesion): boolean => puedeGuias(s, "expedicion.control_bultos");
export const puedeVerEscaneos = (s: Sesion): boolean => puedeGuias(s, "expedicion.historico_escaneos");

/* ---------------- Filas crudas (snake_case) ---------------- */

const textoONada = z
  .string()
  .nullable()
  .transform((v) => v ?? "");

const COLUMNAS_BULTO = "codigo, tipo, referencia, leido_en, leido_por_nombre";
const FilaBultoSchema = z.object({
  codigo: z.string(),
  tipo: TipoBultoSchema,
  referencia: z.string(),
  leido_en: z.string().nullable(),
  leido_por_nombre: z.string().nullable(),
});
type FilaBulto = z.infer<typeof FilaBultoSchema>;

const COLUMNAS_CONTROL = "id, hoja_id, hoja_fecha, local_codigo, local_nombre, avisos";
const FilaControlSchema = z.object({
  id: z.number().int(),
  hoja_id: z.number().int(),
  hoja_fecha: z.string(),
  local_codigo: z.string(),
  local_nombre: textoONada,
  avisos: z.array(z.string()),
});

const aBultoEscaneo = (b: FilaBulto): Escaneo["bultos"][number] => ({
  codigo: b.codigo,
  tipo: b.tipo,
  referencia: b.referencia,
  leidoEn: b.leido_en,
  leidoPor: b.leido_por_nombre,
});

const COLUMNAS_ESCANEO =
  `${COLUMNAS_CONTROL}, iniciado_por_nombre, iniciado_en, finalizado_en, resultado, ` +
  `expedicion_controles_bultos(${COLUMNAS_BULTO}), ` +
  "expedicion_controles_lecturas(codigo, leido_en, leido_por_nombre)";
const FilaEscaneoSchema = FilaControlSchema.extend({
  iniciado_por_nombre: z.string().nullable(),
  iniciado_en: z.string(),
  finalizado_en: z.string().nullable(),
  resultado: ResultadoControlSchema.nullable(),
  expedicion_controles_bultos: z.array(FilaBultoSchema),
  expedicion_controles_lecturas: z.array(
    z.object({ codigo: z.string(), leido_en: z.string(), leido_por_nombre: z.string().nullable() }),
  ),
}).transform(
  (f): Escaneo => ({
    id: f.id,
    hojaId: f.hoja_id,
    hojaFecha: f.hoja_fecha,
    local: { codigo: f.local_codigo, nombre: f.local_nombre },
    iniciadoPor: f.iniciado_por_nombre,
    iniciadoEn: f.iniciado_en,
    finalizadoEn: f.finalizado_en,
    resultado: f.resultado,
    avisos: f.avisos,
    bultos: f.expedicion_controles_bultos.map(aBultoEscaneo),
    ajenos: f.expedicion_controles_lecturas.map((l) => ({
      codigo: l.codigo,
      leidoEn: l.leido_en,
      leidoPor: l.leido_por_nombre,
    })),
  }),
);

/* ---------------- Control de Bultos ---------------- */

const IniciarRpcSchema = z.union([
  z.object({ id: z.number().int().positive(), retomado: z.boolean() }),
  z.object({
    faltan: z.array(z.object({ cab_id: z.number().int(), numero: z.number().int(), cajas: z.number().int() })).min(1),
  }),
]);

const llamarIniciar = async (supabase: SupabaseClient, hoja: number): Promise<z.infer<typeof IniciarRpcSchema>> =>
  IniciarRpcSchema.parse(await llamarRpc(supabase, "expedicion_control_iniciar", { p_hoja: hoja }));

/** Todos los bultos de un control. PostgREST corta en FILAS_POR_PAGINA también lo embebido. */
const leerBultos = (supabase: SupabaseClient, id: number): Promise<FilaBulto[]> =>
  leerPaginado("expedicion_controles_bultos", FilaBultoSchema, (d, h) =>
    supabase.from("expedicion_controles_bultos").select(COLUMNAS_BULTO).eq("control_id", id).order("orden").range(d, h),
  );

async function leerControl(supabase: SupabaseClient, id: number, retomado: boolean): Promise<Control> {
  const [{ data, error }, bultos] = await Promise.all([
    supabase.from("expedicion_controles").select(COLUMNAS_CONTROL).eq("id", id).maybeSingle(),
    leerBultos(supabase, id),
  ]);
  if (error) throw new ErrorSupabase("leer expedicion_controles", error);
  if (!data) throw new ErrorControl("NO_ENCONTRADO", "No existe el control.");
  const f = FilaControlSchema.parse(data);
  return {
    id: f.id,
    hojaId: f.hoja_id,
    hojaFecha: f.hoja_fecha,
    local: { codigo: f.local_codigo, nombre: f.local_nombre },
    retomado,
    avisos: f.avisos,
    bultos: bultos.map((b) => ({
      codigo: b.codigo,
      tipo: b.tipo,
      referencia: b.referencia,
      escaneado: b.leido_en !== null,
    })),
  };
}

/** Empieza o retoma el control de la hoja. Si faltan los códigos de alguna guía, antes los lee del WMS. */
export async function iniciarControl(supabase: SupabaseClient, hoja: number): Promise<Control> {
  const limite = Date.now() + LIMITE_PACKING_MS;
  let inicio = await llamarIniciar(supabase, hoja);
  if ("faltan" in inicio) {
    const { faltan } = inicio;
    const leidas = await leerPackings(await abrirSesionWms(), faltan, limite);
    // Se guardan aunque falte alguna: el reintento pide solo las que faltan.
    await guardarPackings(supabase, leidas);
    const ids = new Set(leidas.map((l) => l.cab_id));
    const sinLeer = faltan.filter((g) => !ids.has(g.cab_id)).map((g) => g.numero);
    if (sinLeer.length > 0) {
      throw new ErrorControl("WMS", `No se pudieron leer del WMS los bultos de ${nombrar(sinLeer)}. Probá de nuevo.`);
    }
    inicio = await llamarIniciar(supabase, hoja);
    if ("faltan" in inicio) throw new ErrorControl("CONFLICTO", "Las guías cambiaron. Probá de nuevo.");
  }
  return leerControl(supabase, inicio.id, inicio.retomado);
}

export async function leerAbiertos(supabase: SupabaseClient): Promise<AbiertosResponse> {
  return { abiertos: z.array(ControlAbiertoSchema).parse(await llamarRpc(supabase, "expedicion_control_abiertos", {})) };
}

/** Guarda lecturas. Devuelve todos los códigos escaneados del control. */
export async function registrarLecturas(supabase: SupabaseClient, id: number, lecturas: readonly Lectura[]): Promise<string[]> {
  return z.array(z.string()).parse(await llamarRpc(supabase, "expedicion_control_lecturas", { p_id: id, p_lecturas: lecturas }));
}

export async function finalizarControl(
  supabase: SupabaseClient,
  id: number,
  lecturas: readonly Lectura[],
  aceptarFaltante: boolean,
): Promise<FinalizarControlResponse> {
  const data = await llamarRpc(supabase, "expedicion_control_finalizar", {
    p_id: id,
    p_lecturas: lecturas,
    p_aceptar: aceptarFaltante,
  });
  return FinalizarControlResponseSchema.parse(data);
}

/* ---------------- Histórico de Escaneos ---------------- */

/** Controles iniciados entre dos días argentinos (inclusive), los más nuevos primero. */
export async function leerEscaneos(supabase: SupabaseClient, desde: string, hasta: string): Promise<EscaneosResponse> {
  const escaneos = await leerPaginado("expedicion_controles", FilaEscaneoSchema, (d, h) =>
    supabase
      .from("expedicion_controles")
      .select(COLUMNAS_ESCANEO)
      .gte("iniciado_en", `${desde}T00:00:00-03:00`)
      .lt("iniciado_en", `${sumarDias(hasta, 1)}T00:00:00-03:00`)
      // Filtra solo las lecturas embebidas, no los controles.
      .eq("expedicion_controles_lecturas.resultado", "ajeno")
      .order("orden", { referencedTable: "expedicion_controles_bultos" })
      .order("leido_en", { referencedTable: "expedicion_controles_lecturas" })
      .order("iniciado_en", { ascending: false })
      .order("id", { ascending: false })
      .range(d, h),
  );
  // Los que llegaron justo al tope pueden venir cortados.
  for (const e of escaneos) {
    if (e.bultos.length >= FILAS_POR_PAGINA) e.bultos = (await leerBultos(supabase, e.id)).map(aBultoEscaneo);
  }
  return { escaneos };
}
