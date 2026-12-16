import { connection } from "next/server";
import { z } from "zod";

import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { permisosDe, puedeVerSeg, responder, responderErrorSeg } from "@/lib/seguimiento/rutas";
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
    const vista = await leerVista(supabase, id?.data ?? null, permisosDe(sesion));
    return responderValidadoEn("seguimiento", "GET", SeguimientoResponseSchema, vista);
  } catch (err) {
    return responderErrorSeg("GET", err);
  }
});

/**
 * DELETE /api/remanentes/seguimiento?importacion=<uuid> → borra la importación con sus contenedores (las
 * equivalencias de locales se conservan) y responde la vista de la última que queda.
 * Permiso `remanentes.seguimiento_eliminar`.
 */
export const DELETE = conPermiso("remanentes.seguimiento_eliminar", async (req, { sesion, supabase }) => {
  await connection();
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("importacion"));
  if (!id.success) return responder("DATOS_INVALIDOS", "Importación inválida.", 400);
  try {
    const borradas = z.number().int().parse(await llamarRpc(supabase, "seguimiento_eliminar", { p_id: id.data }));
    if (borradas === 0) return responder("NO_ENCONTRADO", "La importación no existe o ya se eliminó.", 404);
    return responderValidadoEn("seguimiento", "DELETE", SeguimientoResponseSchema, await leerVista(supabase, null, permisosDe(sesion)));
  } catch (err) {
    return responderErrorSeg("DELETE", err);
  }
});
