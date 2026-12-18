import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerHistorial } from "@/lib/planificacion/pickersServidor";
import { puedeVerGrt, responder, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { HistorialPickersQuerySchema, HistorialPickersResponseSchema } from "@/schemas/planificacion/pickers";

/** GET ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD — asignaciones registradas (inclusive, hasta MAX_DIAS_HISTORIAL días). */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  const query = HistorialPickersQuerySchema.safeParse({
    desde: req.nextUrl.searchParams.get("desde") ?? undefined,
    hasta: req.nextUrl.searchParams.get("hasta") ?? undefined,
  });
  if (!query.success) return responder("INVALIDO", "Indicá desde y hasta con formato AAAA-MM-DD.", 400);
  try {
    const registros = await leerHistorial(supabase, query.data.desde, query.data.hasta);
    return responderValidado("GET pickers historial", HistorialPickersResponseSchema, { registros });
  } catch (err) {
    return responderError("GET pickers historial", err);
  }
});
