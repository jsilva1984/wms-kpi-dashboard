// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  PERMISO_GENERADOR,
  type ErrorGeneradorSchema,
  type GuardarModeloBody,
  type ModeloDetalle,
  type ModeloResumen,
} from "@/schemas/expedicion/generador";

type CodigoError = z.infer<typeof ErrorGeneradorSchema>["error"];
const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  ERROR: 500,
};

export function responderErrorGenerador(error: CodigoError, mensaje: string): Response {
  return NextResponse.json({ error, mensaje }, { status: STATUS[error], headers: { "Cache-Control": "no-store" } });
}

export const puedeGenerar = (s: Sesion): boolean => s.esAdmin || puede(s, PERMISO_GENERADOR);
export const sinPermisoGenerador = (): Response =>
  responderErrorGenerador("SIN_PERMISO", "No tenés permiso para usar el generador de etiquetas.");

const PG_REPETIDO = "23505";

export class ErrorGenerador extends Error {
  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export function responderExcepcionGenerador(contexto: string, err: unknown): Response {
  if (err instanceof ErrorGenerador) return responderErrorGenerador(err.codigo, err.message);
  console.error(`[generador] ${contexto}:`, err);
  return responderErrorGenerador("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

interface FilaResumen {
  id: number;
  nombre: string;
  version: number;
  tamano: ModeloResumen["tamano"];
  origen: ModeloResumen["origen"];
  actualizado_por: string | null;
  actualizado_en: string;
}
interface FilaModelo extends FilaResumen {
  diseno: GuardarModeloBody["diseno"];
  datos: Record<string, unknown>;
  filas: string[][] | null;
}

const TABLA = "expedicion_modelos_etiquetas";
const RESUMEN = "id, nombre, version, tamano, origen, actualizado_por, actualizado_en";
const TODO = `${RESUMEN}, diseno, datos, filas`;

const aResumen = (f: FilaResumen): ModeloResumen => ({
  id: f.id,
  nombre: f.nombre,
  version: f.version,
  tamano: f.tamano,
  origen: f.origen,
  actualizadoPor: f.actualizado_por,
  actualizadoEn: f.actualizado_en,
});

/** El contrato valida el detalle al responder. */
const aDetalle = (f: FilaModelo): ModeloDetalle => ({
  ...aResumen(f),
  modelo: {
    nombre: f.nombre,
    diseno: f.diseno,
    datos: { ...f.datos, ...(f.filas ? { filas: f.filas } : {}) } as GuardarModeloBody["datos"],
  },
});

type FilaGuardar = Pick<FilaModelo, "nombre" | "tamano" | "origen" | "diseno" | "datos" | "filas">;

function aFila({ nombre, diseno, datos }: GuardarModeloBody): FilaGuardar {
  const comun = { nombre, tamano: diseno.tamano, origen: datos.origen, diseno };
  if (datos.origen === "serie") return { ...comun, datos, filas: null };
  const { filas, ...resto } = datos;
  return { ...comun, datos: resto, filas };
}

function errorDb(e: { message: string; code?: string }): Error {
  if (e.code === PG_REPETIDO) return new ErrorGenerador("CONFLICTO", "Ya hay un modelo con ese nombre.");
  return new Error(`${TABLA}: ${e.message}${e.code ? ` (${e.code})` : ""}`);
}

const noExiste = () => new ErrorGenerador("NO_ENCONTRADO", "Ese modelo ya no existe.");

export async function listarModelos(supabase: SupabaseClient): Promise<ModeloResumen[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select(RESUMEN)
    .order("nombre")
    .overrideTypes<FilaResumen[], { merge: false }>();
  if (error) throw errorDb(error);
  return (data ?? []).map(aResumen);
}

export async function leerModelo(supabase: SupabaseClient, id: number): Promise<ModeloDetalle> {
  const { data, error } = await supabase.from(TABLA).select(TODO).eq("id", id).maybeSingle<FilaModelo>();
  if (error) throw errorDb(error);
  if (!data) throw noExiste();
  return aDetalle(data);
}

export async function crearModelo(supabase: SupabaseClient, m: GuardarModeloBody): Promise<ModeloDetalle> {
  const { data, error } = await supabase.from(TABLA).insert(aFila(m)).select(TODO).single<FilaModelo>();
  if (error) throw errorDb(error);
  return aDetalle(data);
}

/** No tocó ninguna fila: no existe o alguien lo cambió antes. */
async function motivoSinCambios(supabase: SupabaseClient, id: number): Promise<Error> {
  const { data, error } = await supabase.from(TABLA).select("id").eq("id", id).maybeSingle();
  if (error) return errorDb(error);
  return data ? new ErrorGenerador("CONFLICTO", "Otra persona cambió este modelo. Volvé a abrirlo.") : noExiste();
}

export async function editarModelo(
  supabase: SupabaseClient,
  id: number,
  version: number,
  m: GuardarModeloBody,
): Promise<ModeloDetalle> {
  const { data, error } = await supabase
    .from(TABLA)
    .update(aFila(m))
    .eq("id", id)
    .eq("version", version)
    .select(TODO)
    .maybeSingle<FilaModelo>();
  if (error) throw errorDb(error);
  if (!data) throw await motivoSinCambios(supabase, id);
  return aDetalle(data);
}

export async function eliminarModelo(supabase: SupabaseClient, id: number, version: number): Promise<void> {
  const { data, error } = await supabase.from(TABLA).delete().eq("id", id).eq("version", version).select("id").maybeSingle();
  if (error) throw errorDb(error);
  if (!data) throw await motivoSinCambios(supabase, id);
}
