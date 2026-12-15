import { connection } from "next/server";
import { z } from "zod";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { puedeImportarSeg, puedeVerSeg, responder, responderErrorSeg } from "@/lib/seguimiento/rutas";
import { leerVista } from "@/lib/seguimiento/servidor";
import { SeguimientoResponseSchema } from "@/schemas/seguimiento/seguimiento";

/** GET /api/remanentes/seguimiento[?importacion=<uuid>] → `SeguimientoResponse` (sin parámetro: la última). */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerSeg(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver el Seguimiento de Remanentes.", 403);
  const param = req.nextUrl.searchParams.get("importacion");
  const id = param ? z.uuid().safeParse(param) : null;
  if (id && !id.success) return responder("DATOS_INVALIDOS", "Importación inválida.", 400);
  try {
    const vista = await leerVista(supabase, id?.data ?? null, puedeImportarSeg(sesion));
    return responderValidadoEn("seguimiento", "GET", SeguimientoResponseSchema, vista);
  } catch (err) {
    return responderErrorSeg("GET", err);
  }
});
