import { connection } from "next/server";

import { crearUsuario } from "@/lib/admin/altaServidor";
import { errorInterno, leerBody, responderValidado } from "@/lib/admin/http";
import { listarUsuarios } from "@/lib/admin/usuarios";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { CrearUsuarioInputSchema, UsuarioCreadoSchema, UsuariosAdminResponseSchema } from "@/schemas/admin/admin";

/**
 * GET /api/admin/usuarios
 * Lista de usuarios (`UsuariosAdminResponseSchema`): admins primero, luego por email.
 */
export const GET = conAdmin(async (_req, { supabase }) => {
  await connection();
  try {
    const usuarios = await listarUsuarios(supabase);
    return responderValidado(UsuariosAdminResponseSchema, usuarios);
  } catch (err) {
    return errorInterno("GET /api/admin/usuarios", err);
  }
});

/** POST /api/admin/usuarios — crea UN usuario ya confirmado (`CrearUsuarioInputSchema`). */
export const POST = conAdmin(async (req, { sesion, supabase }) => {
  await connection();
  const body = await leerBody(req, CrearUsuarioInputSchema);
  if (!body.ok) return body.respuesta;
  try {
    const r = await crearUsuario(supabase, sesion.userId, body.data);
    if (!r.ok) return respuestaAdminError(r.error, r.mensaje, r.status);
    return responderValidado(UsuarioCreadoSchema, r.usuario, 201);
  } catch (err) {
    return errorInterno("POST /api/admin/usuarios", err);
  }
});
