// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/**
 * Lectura paginada y errores de Supabase compartidos por maestros y recálculo.
 * PostgREST corta en 1.000 filas: toda tabla grande se lee con `.range()` hasta agotar.
 */

export const FILAS_POR_PAGINA = 1000;

/** Error de Postgres/PostgREST con el detalle necesario para mapearlo a HTTP. */
export type ErrorPgMinimo = { message: string; code?: string; details?: string | null };

export class ErrorSupabase extends Error {
  readonly code: string | null;
  readonly details: string | null;

  constructor(contexto: string, error: ErrorPgMinimo) {
    super(`${contexto}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
    this.name = "ErrorSupabase";
    this.code = error.code ?? null;
    this.details = error.details ?? null;
  }

  /** `true` si el mensaje o el detalle mencionan `marca` (p. ej. 'SOLO_ADMIN'). */
  menciona(marca: string): boolean {
    return this.message.includes(marca) || (this.details ?? "").includes(marca);
  }
}

type RespuestaPagina = { data: unknown; error: ErrorPgMinimo | null };

/**
 * Lee todas las páginas de una consulta. `consulta(desde, hasta)` debe devolver la consulta
 * con un `.order()` estable y `.range(desde, hasta)`. Cada fila se valida con `fila`.
 */
export async function leerPaginado<T>(
  contexto: string,
  fila: z.ZodType<T>,
  consulta: (desde: number, hasta: number) => PromiseLike<RespuestaPagina>,
): Promise<T[]> {
  const paginaSchema = z.array(fila);
  const salida: T[] = [];
  for (let desde = 0; ; desde += FILAS_POR_PAGINA) {
    const { data, error } = await consulta(desde, desde + FILAS_POR_PAGINA - 1);
    if (error) throw new ErrorSupabase(`leer ${contexto}`, error);
    const parsed = paginaSchema.safeParse(data ?? []);
    if (!parsed.success) {
      throw new Error(`Filas de ${contexto} fuera de formato: ${z.prettifyError(parsed.error)}`);
    }
    for (const f of parsed.data) salida.push(f);
    if (parsed.data.length < FILAS_POR_PAGINA) return salida;
  }
}

/** Llama una RPC y lanza `ErrorSupabase` si falla. */
export async function llamarRpc(
  supabase: SupabaseClient,
  nombre: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw new ErrorSupabase(nombre, error);
  return data as unknown;
}

/** Relación embebida de PostgREST (`tabla(nombre)`): objeto, array o null → nombre o null. */
export const NombreEmbebidoSchema = z
  .union([z.object({ nombre: z.string() }), z.array(z.object({ nombre: z.string() })), z.null()])
  .transform((v): string | null => (Array.isArray(v) ? (v[0]?.nombre ?? null) : (v?.nombre ?? null)));
