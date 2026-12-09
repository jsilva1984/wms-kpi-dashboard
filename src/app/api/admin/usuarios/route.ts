import { connection } from "next/server";

import { errorInterno, leerBody, responderValidado } from "@/lib/admin/http";
import {
  COLUMNAS_PERFIL,
  leerPerfil,
  listarUsuarios,
  mapearUsuario,
  type PerfilAdminRow,
} from "@/lib/admin/usuarios";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import {
  InvitarUsuarioInputSchema,
  UsuarioAdminSchema,
  UsuariosAdminResponseSchema,
} from "@/schemas/admin/admin";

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

/**
 * POST /api/admin/usuarios — invita un usuario por email (`InvitarUsuarioInputSchema`).
 * Requiere SUPABASE_SECRET_KEY (Admin API de Auth). Responde 201 con `UsuarioAdmin`.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();

  const body = await leerBody(req, InvitarUsuarioInputSchema);
  if (!body.ok) return body.respuesta;
  const { email, nombre } = body.data;

  const admin = crearClienteAdmin();
  if (!admin) {
    return respuestaAdminError(
      "FALTA_SECRET_KEY",
      "Falta configurar SUPABASE_SECRET_KEY en el servidor para invitar usuarios.",
      503,
    );
  }

  try {
    // ¿Ya existe un perfil con ese email? (lectura con RLS de admin)
    const existente = await supabase
      .from("perfiles")
      .select("user_id")
      .eq("email", email)
      .limit(1)
      .maybeSingle<{ user_id: string }>();
    if (existente.error) throw new Error(existente.error.message);
    if (existente.data) {
      return respuestaAdminError("YA_EXISTE", "Ya existe un usuario con ese email.", 409);
    }

    const origen = req.nextUrl.origin;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { nombre },
      redirectTo: `${origen}/auth/confirmar?next=/cuenta/contrasena`,
    });
    if (error) {
      // El usuario existe en auth.users aunque no tenga perfil.
      if (error.code === "email_exists" || error.code === "user_already_exists") {
        return respuestaAdminError("YA_EXISTE", "Ya existe un usuario con ese email.", 409);
      }
      throw error;
    }

    const user = data.user;

    // El trigger crea el perfil; si existe y no tiene nombre, se lo completamos.
    let perfil: PerfilAdminRow | null = await leerPerfil(supabase, user.id);
    if (perfil && perfil.nombre === null) {
      const actualizado = await supabase
        .from("perfiles")
        .update({ nombre })
        .eq("user_id", user.id)
        .select(COLUMNAS_PERFIL)
        .maybeSingle<PerfilAdminRow>();
      if (!actualizado.error && actualizado.data) perfil = actualizado.data;
    }

    // Si el trigger aún no lo creó, se construye con los datos del invite.
    const fila: PerfilAdminRow = perfil ?? {
      user_id: user.id,
      email: user.email ?? email,
      nombre,
      es_admin: false,
      created_at: user.created_at,
    };

    return responderValidado(UsuarioAdminSchema, mapearUsuario(fila, []), 201);
  } catch (err) {
    return errorInterno("POST /api/admin/usuarios", err);
  }
});
