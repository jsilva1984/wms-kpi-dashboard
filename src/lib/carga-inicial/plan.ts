// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { ErrorSupabase } from "@/lib/maestros/supabase";
import { TemporadaPlanSchema, type PlanCIResponse } from "@/schemas/carga-inicial/carga-inicial";

const PlanRowSchema = z
  .object({
    fecha_inicio: z.string(),
    fecha_fin: z.string(),
    total_a_procesar: z.coerce.number(),
    proceso_inicial: z.coerce.number(),
    temporada: TemporadaPlanSchema,
    actualizado_en: z.string(),
  })
  .nullable();

/** Plan vigente (fila única) en el formato de `PlanCIResponse`. */
export async function leerPlan(supabase: SupabaseClient, puedeEditar: boolean): Promise<PlanCIResponse> {
  const { data, error } = await supabase
    .from("carga_inicial_plan")
    .select("fecha_inicio, fecha_fin, total_a_procesar, proceso_inicial, temporada, actualizado_en")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer carga_inicial_plan", error);
  const r = PlanRowSchema.parse(data);
  if (!r) return { plan: null, temporada: "VERANO", actualizadoEn: null, puedeEditar };
  return {
    plan: {
      fechaInicio: r.fecha_inicio,
      fechaFin: r.fecha_fin,
      totalAProcesar: r.total_a_procesar,
      procesoInicial: r.proceso_inicial,
    },
    temporada: r.temporada,
    actualizadoEn: new Date(r.actualizado_en).toISOString(),
    puedeEditar,
  };
}
