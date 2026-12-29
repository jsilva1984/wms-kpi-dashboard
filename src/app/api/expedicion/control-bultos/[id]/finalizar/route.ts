import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  finalizarControl,
  puedeControlar,
  responderErrorControl,
  responderExcepcionControl,
  sinPermisoControl,
} from "@/lib/expedicion/controlServidor";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { FinalizarControlBodySchema, FinalizarControlResponseSchema } from "@/schemas/expedicion/controlBultos";

type Contexto = { params: Promise<{ id: string }> };

/** POST `{ lecturas, aceptarFaltante }` → guarda las últimas lecturas y cierra → `{ resultado, escaneados }`. */
export async function POST(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeControlar(sesion)) return sinPermisoControl();
    if (id === null) return responderErrorControl("INVALIDO", "Control inválido.");
    const cuerpo = await leerCuerpo(r, FinalizarControlBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const { lecturas, aceptarFaltante } = cuerpo.valor;
      return responderValidado(
        "POST control-bultos/finalizar",
        FinalizarControlResponseSchema,
        await finalizarControl(supabase, id, lecturas, aceptarFaltante),
      );
    } catch (err) {
      return responderExcepcionControl("POST control-bultos/finalizar", err);
    }
  })(req);
}
