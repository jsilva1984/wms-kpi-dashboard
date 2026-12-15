// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { llamarRpc } from "@/lib/maestros/supabase";

/** Producción diaria, feriados y último día cargado (RPC avance_produccion). */
const ProduccionRpcSchema = z.object({
  dias: z.array(z.tuple([z.string(), z.coerce.number()])),
  ultimo_dia: z.string().nullable(),
  feriados: z.array(z.string()),
});

export async function leerProduccion(
  supabase: SupabaseClient,
  modulo: "carga_inicial" | "remanentes",
  desde: string,
): Promise<{ produccion: Map<string, number>; ultimoDia: string | null; feriados: Set<string> }> {
  const r = ProduccionRpcSchema.parse(await llamarRpc(supabase, "avance_produccion", { p_modulo: modulo, p_desde: desde }));
  return { produccion: new Map(r.dias), ultimoDia: r.ultimo_dia, feriados: new Set(r.feriados) };
}

export const ArchivosRpcSchema = z.object({
  archivos: z.array(z.tuple([z.string(), z.coerce.number(), z.coerce.number()])),
  manuales: z.array(z.string()).optional(),
  ocultos: z.array(z.string()).optional(),
});

export async function leerArchivos(supabase: SupabaseClient, modulo: "carga_inicial" | "remanentes") {
  return ArchivosRpcSchema.parse(await llamarRpc(supabase, "avance_archivos", { p_modulo: modulo }));
}
