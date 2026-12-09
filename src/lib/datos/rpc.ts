// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

import { leerPaginado } from "@/lib/maestros/supabase";

/**
 * Lee TODAS las filas de una función SQL que devuelve tabla (`noecom_*`, `ecom_*`), de a 1.000
 * (PostgREST corta en 1.000). Cada función SQL trae un ORDER BY total, así que
 * la paginación con `.range()` es estable sin `.order()` extra.
 */
export function leerRpcPaginada<T>(
  supabase: SupabaseClient,
  nombre: string,
  args: Record<string, unknown>,
  fila: z.ZodType<T>,
): Promise<T[]> {
  return leerPaginado(nombre, fila, (desde, hasta) =>
    supabase.rpc(nombre, args).range(desde, hasta),
  );
}
