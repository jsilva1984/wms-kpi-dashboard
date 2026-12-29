import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  guardarHoja,
  leerDetalleHoja,
  puedeUsarHojas,
  responderErrorHojas,
  responderExcepcionHojas,
  sinPermisoHojas,
} from "@/lib/expedicion/hojasServidor";
import { DetalleHojaResponseSchema, GuardarHojaResponseSchema, ModificarHojaBodySchema } from "@/schemas/expedicion/hojasRuta";

/**
 * /api/expedicion/hojas-ruta/[id]
 *  - GET → `DetalleHojaResponse` (para ver e imprimir).
 *  - PUT `{ version, datos }` → `{ id, version }`.
 */

type Contexto = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (_r, { sesion, supabase }) => {
    await connection();
    if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
    if (id === null) return responderErrorHojas("INVALIDO", "Hoja de ruta inválida.");
    try {
      return responderValidado("GET hoja-ruta", DetalleHojaResponseSchema, await leerDetalleHoja(supabase, id));
    } catch (err) {
      return responderExcepcionHojas("GET hoja-ruta", err);
    }
  })(req);
}

export async function PUT(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
    if (id === null) return responderErrorHojas("INVALIDO", "Hoja de ruta inválida.");
    const cuerpo = await leerCuerpo(r, ModificarHojaBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const { version, datos } = cuerpo.valor;
      return responderValidado("PUT hoja-ruta", GuardarHojaResponseSchema, await guardarHoja(supabase, { id, version }, datos));
    } catch (err) {
      return responderExcepcionHojas("PUT hoja-ruta", err);
    }
  })(req);
}
