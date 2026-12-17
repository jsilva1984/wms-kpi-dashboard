import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { cerrarPlan, leerPlanes } from "@/lib/planificacion/grtServidor";
import { leerCuerpo, puedeVerGrt, responder, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { CerrarPlanBodySchema, CerrarPlanResponseSchema, PlanesGrtResponseSchema } from "@/schemas/planificacion/grt";

/** GET — planes cerrados, en corrida y los ejecutados en los últimos 7 días. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    return responderValidado("GET planes", PlanesGrtResponseSchema, { planes: await leerPlanes(supabase) });
  } catch (err) {
    return responderError("GET planes", err);
  }
});

/** POST — cierra un plan (no toca el WMS). */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  const cuerpo = await leerCuerpo(req, CerrarPlanBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  if (!puede(sesion, "noecom.planificar", cuerpo.valor.marcaId)) {
    return responder("SIN_PERMISO", "No tenés permiso para armar planes de esa marca.", 403);
  }
  try {
    return responderValidado("POST planes", CerrarPlanResponseSchema, { plan: await cerrarPlan(supabase, cuerpo.valor) });
  } catch (err) {
    return responderError("POST planes", err);
  }
});
