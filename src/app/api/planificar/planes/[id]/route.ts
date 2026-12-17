import { NextResponse, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { deshacerPlan } from "@/lib/planificacion/grtServidor";
import { idDe, puedeArmarGrt, responder, responderError, sinPermiso } from "@/lib/planificacion/rutas";

/** DELETE — deshace un plan cerrado (sus líneas vuelven al árbol). */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  return conSesion(async (_req, { sesion, supabase }) => {
    if (!puedeArmarGrt(sesion)) return sinPermiso("armar");
    if (id === null) return responder("INVALIDO", "Plan inválido.", 400);
    try {
      await deshacerPlan(supabase, id);
      return new NextResponse(null, { status: 204 });
    } catch (err) {
      return responderError("DELETE plan", err);
    }
  })(req);
}
