import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { leerPlan } from "@/lib/carga-inicial/plan";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { GuardarPlanBodySchema, PlanCIResponseSchema } from "@/schemas/carga-inicial/carga-inicial";

/** GET /api/carga-inicial/plan → `PlanCIResponse` (algún permiso del módulo). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  const alguno = sesion.esAdmin || sesion.permisos.some((p) => p.permiso.startsWith("carga_inicial."));
  if (!alguno) return responder("SIN_PERMISO", "No tenés permiso para ver Status Carga Inicial.", 403);
  try {
    const plan = await leerPlan(supabase, puede(sesion, "carga_inicial.datos"));
    return responderValidadoEn("carga_inicial", "GET plan", PlanCIResponseSchema, plan);
  } catch (err) {
    return responderErrorRpc("GET plan", err);
  }
});

/** PUT /api/carga-inicial/plan — `GuardarPlanBody` → `PlanCIResponse`. Permiso `carga_inicial.datos`. */
export const PUT = conPermiso("carga_inicial.datos", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, GuardarPlanBodySchema);
  if (!leido.ok) return leido.respuesta;
  const p = leido.datos;
  try {
    await llamarRpc(supabase, "carga_inicial_guardar_plan", {
      p_inicio: p.fechaInicio,
      p_fin: p.fechaFin,
      p_total: p.totalAProcesar,
      p_proceso: p.procesoInicial,
    });
    return responderValidadoEn("carga_inicial", "PUT plan", PlanCIResponseSchema, await leerPlan(supabase, true));
  } catch (err) {
    return responderErrorRpc("PUT plan", err);
  }
});
