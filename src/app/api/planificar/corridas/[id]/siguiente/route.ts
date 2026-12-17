import type { NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { ejecutarSiguiente } from "@/lib/planificacion/grtServidor";
import { idDe, puedeEjecutarGrt, responder, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { SiguienteGrtResponseSchema } from "@/schemas/planificacion/grt";

// Un plan puede llevar varias subolas (un envío al WMS cada una) y relecturas de la grilla. Si se pasara del límite, el plan
// se vuelve a tomar a los 6 minutos y la verificación previa saltea las subolas que ya quedaron planificadas.
export const maxDuration = 300;

/** POST — ESCRIBE EN EL WMS: ejecuta el siguiente plan pendiente de la corrida y devuelve cómo quedó. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  return conSesion(async (_req, { sesion, supabase }) => {
    if (!puedeEjecutarGrt(sesion)) return sinPermiso("ejecutar");
    if (id === null) return responder("INVALIDO", "Corrida inválida.", 400);
    try {
      return responderValidado("POST siguiente", SiguienteGrtResponseSchema, await ejecutarSiguiente(supabase, id));
    } catch (err) {
      return responderError("POST siguiente", err);
    }
  })(req);
}
