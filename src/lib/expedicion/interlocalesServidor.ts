// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { leerPaginado } from "@/lib/maestros/supabase";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  ErrorInterlocalesSchema,
  GuardarInterlocalResponseSchema,
  MarcaInterlocalSchema,
  TipoEnvioSchema,
  type GuardarInterlocalBody,
  type GuardarInterlocalResponse,
  type Interlocal,
  type InterlocalesResponse,
  type Local,
} from "@/schemas/expedicion/interlocales";

/**
 * Lógica de servidor de Expedición › Interlocales (contrato src/schemas/expedicion/interlocales.ts).
 *  - Lecturas con el cliente del usuario (RLS).
 *  - Escrituras SOLO vía RPC `expedicion_interlocal_guardar` / `expedicion_interlocal_eliminar`.
 */

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorInterlocalesSchema>;
type CodigoError = CuerpoError["error"];
type CodigoEsperado = Exclude<CodigoError, "NO_AUTENTICADO" | "ERROR">;

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  ERROR: 500,
};

/** Error esperado, con mensaje para el usuario. */
export class ErrorInterlocales extends Error {
  readonly codigo: CodigoEsperado;

  constructor(codigo: CodigoEsperado, mensaje: string) {
    super(mensaje);
    this.name = "ErrorInterlocales";
    this.codigo = codigo;
  }
}

export function responderErrorInterlocales(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>(
    { error, mensaje },
    { status: STATUS[error], headers: { "Cache-Control": "no-store" } },
  );
}

/** Convierte cualquier excepción en la respuesta de error del contrato (inesperadas → 500, logueadas). */
export function responderExcepcionInterlocales(contexto: string, err: unknown): Response {
  if (err instanceof ErrorInterlocales) return responderErrorInterlocales(err.codigo, err.message);
  console.error(`[expedicion] ${contexto}:`, err);
  return responderErrorInterlocales("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

type ErrorPg = { message: string; code?: string; details?: string | null };

function errorRpc(rpc: string, e: ErrorPg): Error {
  const esperado = (codigo: CodigoEsperado, porDefecto: string) =>
    new ErrorInterlocales(codigo, e.details?.trim() || porDefecto);
  if (e.code === "42501") return esperado("SIN_PERMISO", "No tenés permiso para hacer este cambio.");
  if (e.code === "22023") return esperado("INVALIDO", "Datos inválidos.");
  if (e.code === "P0002") return esperado("NO_ENCONTRADO", "No existe el interlocal.");
  if (e.message === "CONFLICTO") return esperado("CONFLICTO", "El interlocal cambió. Actualizá y probá de nuevo.");
  return new Error(`${rpc}: ${e.message} (${e.code ?? "sin código"})`);
}

/* ---------------- Permisos ---------------- */

export const puedeUsarInterlocales = (s: Sesion): boolean => s.esAdmin || puede(s, "expedicion.interlocales");
export const puedeEliminarInterlocales = (s: Sesion): boolean =>
  s.esAdmin || puede(s, "expedicion.interlocales_eliminar");

/* ---------------- Filas crudas (snake_case) ---------------- */

/** bigint de Postgres: número en JSON o, por las dudas, string. */
const bigint = z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]);
const textoONada = z
  .string()
  .nullable()
  .transform((v) => v ?? "");

const COLUMNAS =
  "id, version, movimiento, remito, automatico, tipo, fecha, marca, origen_codigo, origen_nombre, destino_codigo, " +
  "destino_nombre, observaciones, bultos, creado_por_nombre, creado_en, expedicion_interlocales_etiquetas(codigo, orden)";

const FilaInterlocalSchema = z
  .object({
    id: bigint,
    version: bigint,
    movimiento: z.string(),
    remito: z.string().nullable(),
    automatico: z.boolean(),
    tipo: TipoEnvioSchema,
    fecha: z.string(),
    marca: MarcaInterlocalSchema.nullable(),
    origen_codigo: z.string(),
    origen_nombre: textoONada,
    destino_codigo: z.string(),
    destino_nombre: textoONada,
    observaciones: z.string().nullable(),
    bultos: z.number().int(),
    creado_por_nombre: z.string().nullable(),
    creado_en: z.iso.datetime({ offset: true }),
    expedicion_interlocales_etiquetas: z.array(z.object({ codigo: z.string(), orden: z.number().int() })),
  })
  .transform(
    (f): Interlocal => ({
      id: f.id,
      version: f.version,
      movimiento: f.movimiento,
      remito: f.remito,
      automatico: f.automatico,
      tipo: f.tipo,
      fecha: f.fecha,
      marca: f.marca,
      origen: { codigo: f.origen_codigo, nombre: f.origen_nombre },
      destino: { codigo: f.destino_codigo, nombre: f.destino_nombre },
      observaciones: f.observaciones,
      bultos: f.bultos,
      etiquetas: f.expedicion_interlocales_etiquetas.sort((a, b) => a.orden - b.orden).map((e) => e.codigo),
      creadoPor: f.creado_por_nombre,
      creadoEn: f.creado_en,
    }),
  );

const FilaLocalSchema = z.object({ codigo: z.string(), nombre: textoONada });
const FilaContadorSchema = z.object({ ultimo_numero: bigint.nullable() });

/* ---------------- Lecturas ---------------- */

const leerPendientes = (supabase: SupabaseClient): Promise<Interlocal[]> =>
  leerPaginado("expedicion_interlocales", FilaInterlocalSchema, (desde, hasta) =>
    supabase
      .from("expedicion_interlocales")
      .select(COLUMNAS)
      .eq("estado", "pendiente")
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .range(desde, hasta),
  );

async function leerLocales(supabase: SupabaseClient): Promise<Local[]> {
  const locales = await leerPaginado("clientes", FilaLocalSchema, (desde, hasta) =>
    supabase
      .from("clientes")
      .select("codigo, nombre")
      .neq("canal", "CLIENTE") // también descarta los null
      .or("borrado.is.null,borrado.neq.Si")
      .order("codigo")
      .range(desde, hasta),
  );
  return locales.sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}

async function leerContador(
  supabase: SupabaseClient,
  tabla: "expedicion_interlocales_contador" | "expedicion_etiquetas_contador",
): Promise<number | null> {
  const { data, error } = await supabase.from(tabla).select("ultimo_numero").eq("id", 1).maybeSingle();
  if (error) throw new Error(`${tabla}: ${error.message} (${error.code})`);
  if (!data) throw new Error(`${tabla}: no hay fila (¿falta la migración o el permiso de lectura?).`);
  return FilaContadorSchema.parse(data).ultimo_numero;
}

export async function leerInterlocales(supabase: SupabaseClient, puedeEliminar: boolean): Promise<InterlocalesResponse> {
  const [interlocales, locales, ultimoNumero, ultimaEtiqueta] = await Promise.all([
    leerPendientes(supabase),
    leerLocales(supabase),
    leerContador(supabase, "expedicion_interlocales_contador"),
    leerContador(supabase, "expedicion_etiquetas_contador"),
  ]);
  return {
    interlocales,
    locales,
    proximoNumero: ultimoNumero === null ? null : ultimoNumero + 1,
    ultimaEtiqueta: ultimaEtiqueta ?? 0,
    puedeEliminar,
  };
}

/* ---------------- Escrituras (RPC) ---------------- */

/** Alta (`edicion` null) o edición. Devuelve el id y el número que quedó. */
export async function guardarInterlocal(
  supabase: SupabaseClient,
  edicion: { id: number; version: number } | null,
  datos: GuardarInterlocalBody,
): Promise<GuardarInterlocalResponse> {
  const { data, error } = await supabase.rpc("expedicion_interlocal_guardar", {
    p_id: edicion?.id ?? null,
    p_version: edicion?.version ?? null,
    p_datos: datos,
  });
  if (error) throw errorRpc("expedicion_interlocal_guardar", error);
  return GuardarInterlocalResponseSchema.parse(data);
}

export async function eliminarInterlocal(supabase: SupabaseClient, id: number, version: number): Promise<void> {
  const { error } = await supabase.rpc("expedicion_interlocal_eliminar", { p_id: id, p_version: version });
  if (error) throw errorRpc("expedicion_interlocal_eliminar", error);
}
