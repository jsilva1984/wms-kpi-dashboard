import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { permisosDe, responderErrorSeg } from "@/lib/seguimiento/rutas";
import { actualizarEstados, leerVista } from "@/lib/seguimiento/servidor";
import { ActualizarEstadosBodySchema, SeguimientoResponseSchema } from "@/schemas/seguimiento/seguimiento";

export const maxDuration = 300;

/** POST { importacion } → reconsulta el WMS (Pre despacho y Despachos) y responde `SeguimientoResponse`. */
export const POST = conPermiso("remanentes.seguimiento_importar", async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, ActualizarEstadosBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    await actualizarEstados(supabase, leido.datos.importacion);
    return responderValidadoEn("seguimiento", "POST estados", SeguimientoResponseSchema, await leerVista(supabase, leido.datos.importacion, permisosDe(sesion)));
  } catch (err) {
    return responderErrorSeg("POST estados", err);
  }
});
