// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { decodificarLineas, LineasRpcSchema, type LineaCI } from "@/lib/carga-inicial/calcular";
import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";

/** Helpers de las rutas de Status Carga Inicial. */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

/** `{ error, mensaje }` con el status pedido (sin caché). */
export function responder(error: string, mensaje: string, status: number): Response {
  return NextResponse.json({ error, mensaje }, { status, headers: SIN_CACHE });
}

/** Mapea el error de una RPC de carga inicial a HTTP; lo desconocido → 500. */
export function responderErrorRpc(contexto: string, err: unknown): Response {
  if (err instanceof ErrorSupabase) {
    const detalle = err.details?.trim() || undefined;
    if (err.menciona("SIN_PERMISO")) return responder("SIN_PERMISO", detalle ?? "No tenés permiso para esta acción.", 403);
    if (err.menciona("DATOS_INVALIDOS")) return responder("DATOS_INVALIDOS", detalle ?? "Datos inválidos.", 400);
    if (err.menciona("SIN_PLAN")) return responder("SIN_PLAN", detalle ?? "Cargá primero el plan.", 409);
  }
  console.error(`[carga_inicial] ${contexto}:`, err);
  return responder("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
}

/** Líneas vigentes de las marcas pedidas, ya decodificadas con las reglas del Panel. */
export async function leerLineas(supabase: SupabaseClient, marcaIds: string[]): Promise<LineaCI[]> {
  const crudo = await llamarRpc(supabase, "carga_inicial_lineas", { p_marcas: marcaIds });
  return decodificarLineas(LineasRpcSchema.parse(crudo));
}

/** Fin de la última actualización OK del módulo (o null). */
export async function ultimaActualizacion(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase
    .from("ingesta_ejecuciones")
    .select("finalizada_en")
    .eq("modulo", "carga_inicial")
    .eq("estado", "ok")
    .order("iniciada_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer ingesta_ejecuciones", error);
  return z.object({ finalizada_en: z.string().nullable() }).nullable().parse(data)?.finalizada_en ?? null;
}
