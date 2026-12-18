import type { NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { ejecutarSiguiente } from "@/lib/planificacion/olasEcomServidor";
import { idDe, puedeEjecutarOlasEcom, responder, responderError, responderValidado, sinPermisoOlasEcom } from "@/lib/planificacion/rutas";
import { SiguienteEcomResponseSchema } from "@/schemas/planificacion/olasEcom";

// Una ola SU lleva hasta 1000 paquetes en un solo envío (timeout de escritura 120 s) más dos lecturas de pedido/find_by.
export const maxDuration = 300;

/** POST — ESCRIBE EN EL WMS: ejecuta la siguiente ola pendiente de la corrida y devuelve cómo quedó. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  return conSesion(async (_req, { sesion, supabase }) => {
    if (!puedeEjecutarOlasEcom(sesion)) return sinPermisoOlasEcom("ejecutar");
    if (id === null) return responder("INVALIDO", "Corrida inválida.", 400);
    try {
      return responderValidado("POST olas-ecom siguiente", SiguienteEcomResponseSchema, await ejecutarSiguiente(supabase, id));
    } catch (err) {
      return responderError("POST olas-ecom siguiente", err);
    }
  })(req);
}
