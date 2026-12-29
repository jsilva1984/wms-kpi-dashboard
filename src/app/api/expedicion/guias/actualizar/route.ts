import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { actualizarGuias, puedeGuias, responderExcepcionGuias, responderGuias, sinPermisoGuias } from "@/lib/expedicion/guiasServidor";
import { ActualizarGuiasResponseSchema } from "@/schemas/expedicion/guias";

export const maxDuration = 120;

/** POST (sin cuerpo) → lee las guías del WMS y actualiza la foto → `ActualizarGuiasResponse`. */
export const POST = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  // Hoja de Ruta usa la misma foto de guías.
  if (!puedeGuias(sesion, "expedicion.para_imprimir") && !puedeGuias(sesion, "expedicion.hoja_ruta")) return sinPermisoGuias();
  try {
    return responderGuias("POST guias/actualizar", ActualizarGuiasResponseSchema, await actualizarGuias(supabase));
  } catch (err) {
    return responderExcepcionGuias("POST guias/actualizar", err);
  }
});
