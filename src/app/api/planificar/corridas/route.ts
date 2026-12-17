import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { crearCorrida, leerCorridas } from "@/lib/planificacion/grtServidor";
import { leerCuerpo, puedeEjecutarGrt, puedeVerGrt, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { CorridaGrtResponseSchema, CorridasGrtResponseSchema, CrearCorridaBodySchema } from "@/schemas/planificacion/grt";

/** GET — últimas 10 corridas (la en curso primero). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    return responderValidado("GET corridas", CorridasGrtResponseSchema, { corridas: await leerCorridas(supabase) });
  } catch (err) {
    return responderError("GET corridas", err);
  }
});

/** POST — crea una corrida con planes cerrados (exige escribir GUARDAR). No escribe en el WMS todavía. */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  if (!puedeEjecutarGrt(sesion)) return sinPermiso("ejecutar");
  const cuerpo = await leerCuerpo(req, CrearCorridaBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const corrida = await crearCorrida(supabase, cuerpo.valor.planIds, cuerpo.valor.pausaSeg);
    return responderValidado("POST corridas", CorridaGrtResponseSchema, { corrida });
  } catch (err) {
    return responderError("POST corridas", err);
  }
});
