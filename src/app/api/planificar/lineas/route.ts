import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { actualizarLineas, leerLineas } from "@/lib/planificacion/grtServidor";
import { puedeEjecutarGrt, puedeVerGrt, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { LecturaGrtResponseSchema, LineasGrtResponseSchema } from "@/schemas/planificacion/grt";

export const maxDuration = 120;

/** GET — líneas pendientes de la última lectura, sin las que ya están en un plan. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    const datos = await leerLineas(supabase);
    return responderValidado("GET lineas", LineasGrtResponseSchema, { ...datos, puedeEjecutar: puedeEjecutarGrt(sesion) });
  } catch (err) {
    return responderError("GET lineas", err);
  }
});

/** POST — relee el WMS (cuenta de planificación, solo lecturas) y reemplaza la foto de líneas pendientes. */
export const POST = conSesion(async (_req, { sesion, supabase }) => {
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    return responderValidado("POST lineas", LecturaGrtResponseSchema, await actualizarLineas(supabase));
  } catch (err) {
    return responderError("POST lineas", err);
  }
});
