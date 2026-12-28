import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  eliminarInterlocal,
  guardarInterlocal,
  puedeEliminarInterlocales,
  puedeUsarInterlocales,
  responderErrorInterlocales,
  responderExcepcionInterlocales,
} from "@/lib/expedicion/interlocalesServidor";
import {
  EditarInterlocalBodySchema,
  EliminarInterlocalBodySchema,
  EliminarInterlocalResponseSchema,
  GuardarInterlocalResponseSchema,
} from "@/schemas/expedicion/interlocales";

/**
 * /api/expedicion/interlocales/[id]
 *  - PUT `EditarInterlocalBody` → `{ id, movimiento }`.
 *  - DELETE `{ version }` → lo anula → `{ ok: true }`.
 */

type Contexto = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeUsarInterlocales(sesion)) return responderErrorInterlocales("SIN_PERMISO", "No tenés permiso para modificar interlocales.");
    if (id === null) return responderErrorInterlocales("INVALIDO", "Interlocal inválido.");
    const cuerpo = await leerCuerpo(r, EditarInterlocalBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const { version, datos } = cuerpo.valor;
      const guardado = await guardarInterlocal(supabase, { id, version }, datos);
      return responderValidado("PUT interlocal", GuardarInterlocalResponseSchema, guardado);
    } catch (err) {
      return responderExcepcionInterlocales("PUT interlocal", err);
    }
  })(req);
}

export async function DELETE(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeEliminarInterlocales(sesion)) return responderErrorInterlocales("SIN_PERMISO", "No tenés permiso para eliminar interlocales.");
    if (id === null) return responderErrorInterlocales("INVALIDO", "Interlocal inválido.");
    const cuerpo = await leerCuerpo(r, EliminarInterlocalBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      await eliminarInterlocal(supabase, id, cuerpo.valor.version);
      return responderValidado("DELETE interlocal", EliminarInterlocalResponseSchema, { ok: true });
    } catch (err) {
      return responderExcepcionInterlocales("DELETE interlocal", err);
    }
  })(req);
}
