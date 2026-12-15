import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { responder, responderErrorRpc, tieneAlgunoRem } from "@/lib/remanentes/rutas";
import { GuardarPlanRemBodySchema, PlanRemResponseSchema, type PlanRemResponse } from "@/schemas/remanentes/remanentes";

const RowSchema = z
  .object({
    fecha_inicio: z.string(),
    fecha_fin: z.string(),
    proceso_inicial: z.coerce.number(),
    target: z.coerce.number(),
    actualizado_en: z.string(),
  })
  .nullable();

async function leerPlan(supabase: SupabaseClient, puedeEditar: boolean): Promise<PlanRemResponse> {
  const { data, error } = await supabase
    .from("remanentes_plan")
    .select("fecha_inicio, fecha_fin, proceso_inicial, target, actualizado_en")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer remanentes_plan", error);
  const r = RowSchema.parse(data);
  if (!r) return { plan: null, actualizadoEn: null, puedeEditar };
  return {
    plan: { fechaInicio: r.fecha_inicio, fechaFin: r.fecha_fin, procesoInicial: r.proceso_inicial, target: r.target },
    actualizadoEn: new Date(r.actualizado_en).toISOString(),
    puedeEditar,
  };
}

/** GET → `PlanRemResponse` (algún permiso del módulo). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!tieneAlgunoRem(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver Status Remanentes.", 403);
  try {
    return responderValidadoEn("remanentes", "GET plan", PlanRemResponseSchema, await leerPlan(supabase, puede(sesion, "remanentes.datos")));
  } catch (err) {
    return responderErrorRpc("GET plan remanentes", err);
  }
});

/** PUT `GuardarPlanRemBody` → `PlanRemResponse` (permiso `remanentes.datos`). */
export const PUT = conPermiso("remanentes.datos", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, GuardarPlanRemBodySchema);
  if (!leido.ok) return leido.respuesta;
  const p = leido.datos;
  try {
    await llamarRpc(supabase, "remanentes_guardar_plan", {
      p_inicio: p.fechaInicio,
      p_fin: p.fechaFin,
      p_proceso: p.procesoInicial,
      p_target: p.target,
    });
    return responderValidadoEn("remanentes", "PUT plan", PlanRemResponseSchema, await leerPlan(supabase, true));
  } catch (err) {
    return responderErrorRpc("PUT plan remanentes", err);
  }
});
