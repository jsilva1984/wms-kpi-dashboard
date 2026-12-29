import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  crearModelo,
  listarModelos,
  puedeGenerar,
  responderExcepcionGenerador,
  sinPermisoGenerador,
} from "@/lib/expedicion/generadorServidor";
import { GuardarModeloBodySchema, ModeloDetalleSchema, ModelosResponseSchema } from "@/schemas/expedicion/generador";

/** /api/expedicion/generador — GET: modelos sin sus datos. POST `GuardarModeloBody`: alta → `ModeloDetalle`. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeGenerar(sesion)) return sinPermisoGenerador();
  try {
    return responderValidado("GET generador", ModelosResponseSchema, { modelos: await listarModelos(supabase) });
  } catch (err) {
    return responderExcepcionGenerador("GET", err);
  }
});

export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeGenerar(sesion)) return sinPermisoGenerador();
  const cuerpo = await leerCuerpo(req, GuardarModeloBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidado("POST generador", ModeloDetalleSchema, await crearModelo(supabase, cuerpo.valor));
  } catch (err) {
    return responderExcepcionGenerador("POST", err);
  }
});
