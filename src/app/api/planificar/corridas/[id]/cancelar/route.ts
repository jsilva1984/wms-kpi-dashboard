import type { NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { cancelarCorrida } from "@/lib/planificacion/grtServidor";
import { idDe, puedeEjecutarGrt, responder, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import { CorridaGrtResponseSchema } from "@/schemas/planificacion/grt";

/** POST — cancela la corrida: los planes sin ejecutar vuelven a cerrado. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  return conSesion(async (_req, { sesion, supabase }) => {
    if (!puedeEjecutarGrt(sesion)) return sinPermiso("ejecutar");
    if (id === null) return responder("INVALIDO", "Corrida inválida.", 400);
    try {
      return responderValidado("POST cancelar", CorridaGrtResponseSchema, { corrida: await cancelarCorrida(supabase, id) });
    } catch (err) {
      return responderError("POST cancelar", err);
    }
  })(req);
}
