import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { guardarHoja, leerHojas, puedeUsarHojas, responderExcepcionHojas, sinPermisoHojas } from "@/lib/expedicion/hojasServidor";
import { GuardarHojaBodySchema, GuardarHojaResponseSchema, HojasResponseSchema } from "@/schemas/expedicion/hojasRuta";

/**
 * /api/expedicion/hojas-ruta
 *  - GET  → `HojasResponse` (locales con envíos pendientes y últimas hojas).
 *  - POST `GuardarHojaBody` → alta → `{ id, version }`.
 */

export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
  try {
    return responderValidado("GET hojas-ruta", HojasResponseSchema, await leerHojas(supabase));
  } catch (err) {
    return responderExcepcionHojas("GET hojas-ruta", err);
  }
});

export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
  const cuerpo = await leerCuerpo(req, GuardarHojaBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidado("POST hojas-ruta", GuardarHojaResponseSchema, await guardarHoja(supabase, null, cuerpo.valor));
  } catch (err) {
    return responderExcepcionHojas("POST hojas-ruta", err);
  }
});
