// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { ErrorSupabase } from "@/lib/maestros/supabase";

export { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";

/** Fin de la última actualización OK de Remanentes (o null). */
export async function ultimaActualizacionRem(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase
    .from("ingesta_ejecuciones")
    .select("finalizada_en")
    .eq("modulo", "remanentes")
    .eq("estado", "ok")
    .order("iniciada_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer ingesta_ejecuciones", error);
  return z.object({ finalizada_en: z.string().nullable() }).nullable().parse(data)?.finalizada_en ?? null;
}

/** ¿Tiene algún permiso del módulo? */
export function tieneAlgunoRem(sesion: { esAdmin: boolean; permisos: { permiso: string }[] }): boolean {
  return sesion.esAdmin || sesion.permisos.some((p) => p.permiso.startsWith("remanentes."));
}
