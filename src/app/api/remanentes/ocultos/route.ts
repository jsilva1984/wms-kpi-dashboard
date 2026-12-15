import { connection, NextResponse } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { responderErrorRpc } from "@/lib/remanentes/rutas";
import { ArchivoBodySchema } from "@/schemas/remanentes/remanentes";

function ocultar(valor: boolean) {
  return conPermiso("remanentes.ocultar", async (req, { supabase }) => {
    await connection();
    const leido = await leerCuerpo(req, ArchivoBodySchema);
    if (!leido.ok) return leido.respuesta;
    try {
      await llamarRpc(supabase, "remanentes_ocultar", { p_archivo: leido.datos.archivo, p_ocultar: valor });
      return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      return responderErrorRpc(valor ? "POST ocultos" : "DELETE ocultos", err);
    }
  });
}

/** POST { archivo } → oculta el archivo (sigue en la base, no se ve ni cuenta en Avance Plan). */
export const POST = ocultar(true);
/** DELETE { archivo } → lo vuelve a mostrar. */
export const DELETE = ocultar(false);
