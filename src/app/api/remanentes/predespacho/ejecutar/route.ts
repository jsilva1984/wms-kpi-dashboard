import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { responderErrorPre } from "@/lib/predespacho/rutas";
import { ejecutarPlan } from "@/lib/predespacho/servidor";
import { EjecutarBodySchema, EjecutarResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 300;

/**
 * POST { plan, confirmacion: "GUARDAR" } → ESCRIBE en el WMS: reasigna al destino y genera los remitos del plan.
 * Responde `EjecutarResponse` con el plan terminado (EJECUTADO / PARCIAL / ERROR).
 */
export const POST = conPermiso("remanentes.predespacho_ejecutar", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, EjecutarBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    return responderValidadoEn("predespacho", "POST ejecutar", EjecutarResponseSchema, { plan: await ejecutarPlan(supabase, leido.datos.plan) });
  } catch (err) {
    return responderErrorPre("POST ejecutar", err);
  }
});
