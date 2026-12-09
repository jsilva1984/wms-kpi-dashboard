import { connection } from "next/server";

import { errorInterno, responderValidado } from "@/lib/admin/http";
import { listarUsuarios } from "@/lib/admin/usuarios";
import { conAdmin } from "@/lib/auth/sesion";
import { UsuariosAdminResponseSchema } from "@/schemas/admin/admin";

/**
 * GET /api/admin/usuarios
 * Lista de usuarios (`UsuariosAdminResponseSchema`): admins primero, luego por email.
 * Los usuarios se registran solos en /registro; el admin solo otorga permisos.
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
