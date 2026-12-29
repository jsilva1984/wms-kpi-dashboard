import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { idLoteDe as idDe, leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  editarModelo,
  eliminarModelo,
  leerModelo,
  puedeGenerar,
  responderErrorGenerador,
  responderExcepcionGenerador,
  sinPermisoGenerador,
} from "@/lib/expedicion/generadorServidor";
import {
  EditarModeloBodySchema,
  EliminarModeloBodySchema,
  EliminarModeloResponseSchema,
  ModeloDetalleSchema,
} from "@/schemas/expedicion/generador";

/**
 * /api/expedicion/generador/[id]
 *  - GET → `ModeloDetalle` con sus datos.
 *  - PUT `{ version, modelo }` → reemplaza el modelo → `ModeloDetalle`.
 *  - DELETE `{ version }` → `{ ok: true }`.
 */

type Contexto = { params: Promise<{ id: string }> };
const idInvalido = () => responderErrorGenerador("INVALIDO", "Modelo inválido.");

export async function GET(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (_r, { sesion, supabase }) => {
    await connection();
    if (!puedeGenerar(sesion)) return sinPermisoGenerador();
    if (id === null) return idInvalido();
    try {
      return responderValidado("GET modelo", ModeloDetalleSchema, await leerModelo(supabase, id));
    } catch (err) {
      return responderExcepcionGenerador("GET modelo", err);
    }
  })(req);
}

export async function PUT(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeGenerar(sesion)) return sinPermisoGenerador();
    if (id === null) return idInvalido();
    const cuerpo = await leerCuerpo(r, EditarModeloBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const { version, modelo } = cuerpo.valor;
      return responderValidado("PUT modelo", ModeloDetalleSchema, await editarModelo(supabase, id, version, modelo));
    } catch (err) {
      return responderExcepcionGenerador("PUT modelo", err);
    }
  })(req);
}

export async function DELETE(req: NextRequest, { params }: Contexto) {
  const id = idDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeGenerar(sesion)) return sinPermisoGenerador();
    if (id === null) return idInvalido();
    const cuerpo = await leerCuerpo(r, EliminarModeloBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      await eliminarModelo(supabase, id, cuerpo.valor.version);
      return responderValidado("DELETE modelo", EliminarModeloResponseSchema, { ok: true });
    } catch (err) {
      return responderExcepcionGenerador("DELETE modelo", err);
    }
  })(req);
}
