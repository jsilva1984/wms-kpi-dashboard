import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { asignarOlas, leerOlas } from "@/lib/planificacion/pickersServidor";
import { leerCuerpo, puedeEjecutarGrt, puedeVerGrt, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { abrirSesionPlanificacion } from "@/lib/planificacion/wms";
import { AsignarPickersBodySchema, AsignarPickersResponseSchema, OlasPickersResponseSchema } from "@/schemas/planificacion/pickers";

// POST asigna hasta 30 olas en serie (resumen + asignar + guardar + relectura de find_by por ola).
export const maxDuration = 300;

/** GET — olas PI_PENDIENTE sin agrupación planificadas en el tablero (no AWADA) con el cálculo de pickers (solo lecturas). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    const { olas, leidoEn } = await leerOlas(supabase, await abrirSesionPlanificacion());
    return responderValidado("GET pickers", OlasPickersResponseSchema, { olas, leidoEn, puedeAsignar: puedeEjecutarGrt(sesion) });
  } catch (err) {
    return responderError("GET pickers", err);
  }
});

/** POST — asigna y guarda la agrupación en el WMS, ola por ola (una falla no corta el resto). */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  if (!puedeEjecutarGrt(sesion)) return sinPermiso("ejecutar");
  const cuerpo = await leerCuerpo(req, AsignarPickersBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const resultado = await asignarOlas(supabase, await abrirSesionPlanificacion(), cuerpo.valor);
    return responderValidado("POST pickers", AsignarPickersResponseSchema, resultado);
  } catch (err) {
    return responderError("POST pickers", err);
  }
});
