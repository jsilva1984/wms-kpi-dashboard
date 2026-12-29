import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  anularHoja,
  puedeUsarHojas,
  responderErrorHojas,
  responderExcepcionHojas,
  sinPermisoHojas,
} from "@/lib/expedicion/hojasServidor";
import { OkHojaResponseSchema, VersionHojaBodySchema } from "@/schemas/expedicion/hojasRuta";

type Contexto = { params: Promise<{ id: string }> };

/** POST `{ version }` → anula la hoja y libera sus envíos → `{ ok: true }`. */
export async function POST(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
    if (id === null) return responderErrorHojas("INVALIDO", "Hoja de ruta inválida.");
    const cuerpo = await leerCuerpo(r, VersionHojaBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      await anularHoja(supabase, id, cuerpo.valor.version);
      return responderValidado("POST hoja-ruta/anular", OkHojaResponseSchema, { ok: true });
    } catch (err) {
      return responderExcepcionHojas("POST hoja-ruta/anular", err);
    }
  })(req);
}
