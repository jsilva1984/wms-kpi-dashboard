import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  puedeControlar,
  registrarLecturas,
  responderErrorControl,
  responderExcepcionControl,
  sinPermisoControl,
} from "@/lib/expedicion/controlServidor";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { LecturasBodySchema, LecturasResponseSchema } from "@/schemas/expedicion/controlBultos";

type Contexto = { params: Promise<{ id: string }> };

/** POST `{ lecturas }` → las guarda (reenviarlas no duplica) → `{ escaneados }`. */
export async function POST(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeControlar(sesion)) return sinPermisoControl();
    if (id === null) return responderErrorControl("INVALIDO", "Control inválido.");
    const cuerpo = await leerCuerpo(r, LecturasBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const escaneados = await registrarLecturas(supabase, id, cuerpo.valor.lecturas);
      return responderValidado("POST control-bultos/lecturas", LecturasResponseSchema, { escaneados });
    } catch (err) {
      return responderExcepcionControl("POST control-bultos/lecturas", err);
    }
  })(req);
}
