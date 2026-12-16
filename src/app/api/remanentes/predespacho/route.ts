import { connection } from "next/server";
import { z } from "zod";

import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { puedeEjecutarPre, puedeVerPre, responder, responderErrorPre } from "@/lib/predespacho/rutas";
import { crearPlan, leerVista } from "@/lib/predespacho/servidor";
import { CrearPlanBodySchema, PredespachoResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 120;

/** GET → `PredespachoResponse` (planes pendientes y ejecutados de los últimos 30 días). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerPre(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver el Predespacho de Remanentes.", 403);
  try {
    return responderValidadoEn("predespacho", "GET", PredespachoResponseSchema, await leerVista(supabase, puedeEjecutarPre(sesion)));
  } catch (err) {
    return responderErrorPre("GET", err);
  }
});

/** POST `CrearPlanBody` → revalida en el WMS, guarda el plan y responde `PredespachoResponse`. */
export const POST = conPermiso("remanentes.predespacho", async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, CrearPlanBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    await crearPlan(supabase, leido.datos);
    return responderValidadoEn("predespacho", "POST", PredespachoResponseSchema, await leerVista(supabase, puedeEjecutarPre(sesion)));
  } catch (err) {
    return responderErrorPre("POST", err);
  }
});

/** DELETE ?plan=<uuid> → borra un plan pendiente y responde `PredespachoResponse`. */
export const DELETE = conPermiso("remanentes.predespacho", async (req, { sesion, supabase }) => {
  await connection();
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("plan"));
  if (!id.success) return responder("DATOS_INVALIDOS", "Plan inválido.", 400);
  try {
    const borrados = z.number().int().parse(await llamarRpc(supabase, "predespacho_eliminar", { p_id: id.data }));
    if (borrados === 0) return responder("NO_ENCONTRADO", "El plan no existe o ya no está pendiente.", 404);
    return responderValidadoEn("predespacho", "DELETE", PredespachoResponseSchema, await leerVista(supabase, puedeEjecutarPre(sesion)));
  } catch (err) {
    return responderErrorPre("DELETE", err);
  }
});
