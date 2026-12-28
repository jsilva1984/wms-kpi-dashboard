import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  guardarInterlocal,
  leerInterlocales,
  puedeEliminarInterlocales,
  puedeUsarInterlocales,
  responderErrorInterlocales,
  responderExcepcionInterlocales,
} from "@/lib/expedicion/interlocalesServidor";
import {
  GuardarInterlocalBodySchema,
  GuardarInterlocalResponseSchema,
  InterlocalesResponseSchema,
} from "@/schemas/expedicion/interlocales";

/**
 * /api/expedicion/interlocales
 *  - GET  → `InterlocalesResponse` (pendientes y datos del formulario).
 *  - POST `GuardarInterlocalBody` → alta → `{ id, movimiento }`.
 */

export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarInterlocales(sesion)) return responderErrorInterlocales("SIN_PERMISO", "No tenés permiso para ver Interlocales.");
  try {
    const datos = await leerInterlocales(supabase, puedeEliminarInterlocales(sesion));
    return responderValidado("GET interlocales", InterlocalesResponseSchema, datos);
  } catch (err) {
    return responderExcepcionInterlocales("GET interlocales", err);
  }
});

export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarInterlocales(sesion)) return responderErrorInterlocales("SIN_PERMISO", "No tenés permiso para cargar interlocales.");
  const cuerpo = await leerCuerpo(req, GuardarInterlocalBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const guardado = await guardarInterlocal(supabase, null, cuerpo.valor);
    return responderValidado("POST interlocales", GuardarInterlocalResponseSchema, guardado);
  } catch (err) {
    return responderExcepcionInterlocales("POST interlocales", err);
  }
});
