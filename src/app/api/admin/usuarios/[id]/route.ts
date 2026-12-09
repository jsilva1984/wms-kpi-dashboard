import { connection } from "next/server";

import {
  errorInterno,
  errorMenciona,
  esUuid,
  idInvalido,
  leerBody,
  responderValidado,
} from "@/lib/admin/http";
import { leerDetalleUsuario } from "@/lib/admin/usuarios";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import {
  ActualizarUsuarioInputSchema,
  UsuarioDetalleResponseSchema,
} from "@/schemas/admin/admin";

const MENSAJE_NO_ENCONTRADO = "No existe un usuario con ese id.";
const MENSAJE_AUTO_DEGRADACION = "No podés quitarte el rol de administrador a vos mismo.";
const MENSAJE_ULTIMO_ADMIN = "Tiene que quedar al menos un administrador.";

/**
 * GET /api/admin/usuarios/[id]
 * Detalle del usuario + permisos (`UsuarioDetalleResponseSchema`).
 */
export const GET = conAdmin<{ id: string }>(async (_req, { supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();

  try {
    const detalle = await leerDetalleUsuario(supabase, id);
    if (!detalle) return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADO, 404);
    return responderValidado(UsuarioDetalleResponseSchema, detalle);
  } catch (err) {
    return errorInterno("GET /api/admin/usuarios/[id]", err);
  }
});

/**
 * PATCH /api/admin/usuarios/[id] — `ActualizarUsuarioInputSchema` (nombre, esAdmin).
 * Responde el detalle actualizado (`UsuarioDetalleResponseSchema`).
 */
export const PATCH = conAdmin<{ id: string }>(async (req, { sesion, supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();

  const body = await leerBody(req, ActualizarUsuarioInputSchema);
  if (!body.ok) return body.respuesta;
  const { nombre, esAdmin } = body.data;

  // Chequeo previo (la DB también lo impide con 'AUTO_DEGRADACION').
  if (id === sesion.userId && esAdmin === false) {
    return respuestaAdminError("AUTO_DEGRADACION", MENSAJE_AUTO_DEGRADACION, 400);
  }

  const cambios: { nombre?: string; es_admin?: boolean } = {};
  if (nombre !== undefined) cambios.nombre = nombre;
  if (esAdmin !== undefined) cambios.es_admin = esAdmin;

  try {
    const { data, error } = await supabase
      .from("perfiles")
      .update(cambios)
      .eq("user_id", id)
      .select("user_id")
      .overrideTypes<Array<{ user_id: string }>, { merge: false }>();

    if (error) {
      if (errorMenciona(error, "AUTO_DEGRADACION")) {
        return respuestaAdminError("AUTO_DEGRADACION", MENSAJE_AUTO_DEGRADACION, 400);
      }
      if (errorMenciona(error, "ULTIMO_ADMIN")) {
        return respuestaAdminError("AUTO_DEGRADACION", MENSAJE_ULTIMO_ADMIN, 400);
      }
      throw error;
    }
    if (!data || data.length === 0) {
      return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADO, 404);
    }

    const detalle = await leerDetalleUsuario(supabase, id);
    if (!detalle) return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADO, 404);
    return responderValidado(UsuarioDetalleResponseSchema, detalle);
  } catch (err) {
    return errorInterno("PATCH /api/admin/usuarios/[id]", err);
  }
});
