import type { NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { cancelarCorrida } from "@/lib/planificacion/olasEcomServidor";
import { idDe, puedeEjecutarOlasEcom, responder, responderError, responderValidado, sinPermisoOlasEcom } from "@/lib/planificacion/rutas";
import { CorridaEcomResponseSchema } from "@/schemas/planificacion/olasEcom";

/** POST — cancela la corrida: las olas sin ejecutar quedan canceladas. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  return conSesion(async (_req, { sesion, supabase }) => {
    if (!puedeEjecutarOlasEcom(sesion)) return sinPermisoOlasEcom("ejecutar");
    if (id === null) return responder("INVALIDO", "Corrida inválida.", 400);
    try {
      return responderValidado("POST olas-ecom cancelar", CorridaEcomResponseSchema, { corrida: await cancelarCorrida(supabase, id) });
    } catch (err) {
      return responderError("POST olas-ecom cancelar", err);
    }
  })(req);
}
