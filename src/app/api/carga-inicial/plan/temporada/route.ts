import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { leerPlan } from "@/lib/carga-inicial/plan";
import { responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { GuardarTemporadaBodySchema, PlanCIResponseSchema } from "@/schemas/carga-inicial/carga-inicial";

/**
 * PUT /api/carga-inicial/plan/temporada — `GuardarTemporadaBody` → `PlanCIResponse`.
 * Sin plan cargado → 409 SIN_PLAN. Permiso `carga_inicial.datos`.
 */
export const PUT = conPermiso("carga_inicial.datos", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, GuardarTemporadaBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    await llamarRpc(supabase, "carga_inicial_guardar_temporada", { p_temporada: leido.datos.temporada });
    return responderValidadoEn("carga_inicial", "PUT temporada", PlanCIResponseSchema, await leerPlan(supabase, true));
  } catch (err) {
    return responderErrorRpc("PUT temporada", err);
  }
});
