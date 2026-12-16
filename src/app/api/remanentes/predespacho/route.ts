import { connection } from "next/server";
import { z } from "zod";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { origenDe, puedeArmarPre, puedeEjecutarPre, puedeVerPre, responder, responderErrorPre, sinPermisoPre } from "@/lib/predespacho/rutas";
import { crearPlan, leerPlan, leerVista } from "@/lib/predespacho/servidor";
import { CrearPlanBodySchema, CrearPlanResponseSchema, PredespachoResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 120;

/** GET ?origen=remanentes|despacho → `PredespachoResponse` (planes pendientes y ejecutados de los últimos 30 días). */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const origen = origenDe(req.nextUrl.searchParams.get("origen"));
  if (!origen) return responder("DATOS_INVALIDOS", "Origen inválido.", 400);
  if (!puedeVerPre(sesion, origen)) return sinPermisoPre(origen, "ver");
  try {
    return responderValidadoEn("predespacho", "GET", PredespachoResponseSchema, await leerVista(supabase, origen, puedeEjecutarPre(sesion, origen)));
  } catch (err) {
    return responderErrorPre("GET", err);
  }
});

/** POST `CrearPlanBody` → revalida en el WMS, guarda el/los plan(es) y responde `CrearPlanResponse`. */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, CrearPlanBodySchema);
  if (!leido.ok) return leido.respuesta;
  const { origen } = leido.datos;
  if (!puedeArmarPre(sesion, origen)) return sinPermisoPre(origen, "armar");
  try {
    const creado = await crearPlan(supabase, leido.datos);
    return responderValidadoEn("predespacho", "POST", CrearPlanResponseSchema, {
      ...(await leerVista(supabase, origen, puedeEjecutarPre(sesion, origen))),
      ...creado,
    });
  } catch (err) {
    return responderErrorPre("POST", err);
  }
});

/** DELETE ?plan=<uuid> → borra un plan pendiente y responde `PredespachoResponse` de su origen. */
export const DELETE = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("plan"));
  if (!id.success) return responder("DATOS_INVALIDOS", "Plan inválido.", 400);
  try {
    const { origen } = await leerPlan(supabase, id.data);
    if (!puedeArmarPre(sesion, origen)) return sinPermisoPre(origen, "armar");
    const borrados = z.number().int().parse(await llamarRpc(supabase, "predespacho_eliminar", { p_id: id.data }));
    if (borrados === 0) return responder("NO_ENCONTRADO", "El plan no existe o ya no está pendiente.", 404);
    return responderValidadoEn("predespacho", "DELETE", PredespachoResponseSchema, await leerVista(supabase, origen, puedeEjecutarPre(sesion, origen)));
  } catch (err) {
    return responderErrorPre("DELETE", err);
  }
});
