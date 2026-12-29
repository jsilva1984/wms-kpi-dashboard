import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  iniciarControl,
  leerAbiertos,
  puedeControlar,
  responderExcepcionControl,
  sinPermisoControl,
} from "@/lib/expedicion/controlServidor";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { AbiertosResponseSchema, ControlSchema, IniciarControlBodySchema } from "@/schemas/expedicion/controlBultos";

/** Empezar puede leer packing lists del WMS. */
export const maxDuration = 120;

/**
 * /api/expedicion/control-bultos
 *  - GET  → `AbiertosResponse` (los que empezó el usuario y no terminó).
 *  - POST `{ hoja }` → empieza o retoma → `Control`.
 */

export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeControlar(sesion)) return sinPermisoControl();
  try {
    return responderValidado("GET control-bultos", AbiertosResponseSchema, await leerAbiertos(supabase));
  } catch (err) {
    return responderExcepcionControl("GET control-bultos", err);
  }
});

export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeControlar(sesion)) return sinPermisoControl();
  const cuerpo = await leerCuerpo(req, IniciarControlBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidado("POST control-bultos", ControlSchema, await iniciarControl(supabase, cuerpo.valor.hoja));
  } catch (err) {
    return responderExcepcionControl("POST control-bultos", err);
  }
});
