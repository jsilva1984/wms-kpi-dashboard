import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { crearCorrida, leerCorridas } from "@/lib/planificacion/olasEcomServidor";
import {
  leerCuerpo,
  puedeEjecutarOlasEcom,
  puedeVerOlasEcom,
  responderError,
  responderValidado,
  sinPermisoOlasEcom,
} from "@/lib/planificacion/rutas";
import { CorridaEcomResponseSchema, CorridasEcomResponseSchema, CrearCorridaEcomBodySchema } from "@/schemas/planificacion/olasEcom";

// POST relee el WMS (pedidos pendientes, sectores y usuarios) para verificar la propuesta antes de crear la corrida.
export const maxDuration = 60;

/** GET — últimas 10 corridas (la en curso primero) con sus olas. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerOlasEcom(sesion)) return sinPermisoOlasEcom("ver");
  try {
    return responderValidado("GET olas-ecom corridas", CorridasEcomResponseSchema, { corridas: await leerCorridas(supabase) });
  } catch (err) {
    return responderError("GET olas-ecom corridas", err);
  }
});

/** POST — crea una corrida con olas de la propuesta vigente (exige escribir GUARDAR). No escribe en el WMS todavía. */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  if (!puedeEjecutarOlasEcom(sesion)) return sinPermisoOlasEcom("ejecutar");
  const cuerpo = await leerCuerpo(req, CrearCorridaEcomBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidado("POST olas-ecom corridas", CorridaEcomResponseSchema, { corrida: await crearCorrida(supabase, cuerpo.valor) });
  } catch (err) {
    return responderError("POST olas-ecom corridas", err);
  }
});
