import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { puedeEjecutarPre, responderErrorPre, sinPermisoPre } from "@/lib/predespacho/rutas";
import { ejecutarPlan, leerPlan } from "@/lib/predespacho/servidor";
import { EjecutarBodySchema, EjecutarResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 300;

/**
 * POST { plan, confirmacion: "GUARDAR" } → ESCRIBE en el WMS: (remanentes) reasigna al destino y genera los remitos del plan.
 * El permiso depende del origen del plan. Responde `EjecutarResponse` con el plan terminado (EJECUTADO / PARCIAL / ERROR).
 */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, EjecutarBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    const plan = await leerPlan(supabase, leido.datos.plan);
    if (!puedeEjecutarPre(sesion, plan.origen)) return sinPermisoPre(plan.origen, "ejecutar");
    return responderValidadoEn("predespacho", "POST ejecutar", EjecutarResponseSchema, { plan: await ejecutarPlan(supabase, plan.id, plan) });
  } catch (err) {
    return responderErrorPre("POST ejecutar", err);
  }
});
