import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerOpciones } from "@/lib/planificacion/grtServidor";
import { puedeVerGrt, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { OpcionesGrtResponseSchema } from "@/schemas/planificacion/grt";

export const maxDuration = 60;

/** GET — sectores y pickers del WMS para el formulario del plan (solo lecturas). */
export const GET = conSesion(async (_req, { sesion }) => {
  await connection();
  if (!puedeVerGrt(sesion)) return sinPermiso("ver");
  try {
    return responderValidado("GET opciones", OpcionesGrtResponseSchema, await leerOpciones());
  } catch (err) {
    return responderError("GET opciones", err);
  }
});
