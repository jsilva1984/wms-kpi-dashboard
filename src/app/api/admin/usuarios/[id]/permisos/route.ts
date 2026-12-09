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
  AplicarPermisosInputSchema,
  UsuarioDetalleResponseSchema,
} from "@/schemas/admin/admin";

/** Código Postgres de violación de FK (usuario o marca inexistente). */
const PG_FK_VIOLATION = "23503";

/**
 * PUT /api/admin/usuarios/[id]/permisos — diff atómico (`AplicarPermisosInputSchema`)
 * vía RPC `aplicar_permisos`. Responde el detalle actualizado
 * (`UsuarioDetalleResponseSchema`).
 */
export const PUT = conAdmin<{ id: string }>(async (req, { supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();

  const body = await leerBody(req, AplicarPermisosInputSchema);
  if (!body.ok) return body.respuesta;
  const { otorgar, revocar } = body.data;

  try {
    const { error } = await supabase.rpc("aplicar_permisos", {
      p_user: id,
      p_otorgar: otorgar,
      p_revocar: revocar,
    });

    if (error) {
      if (errorMenciona(error, "SOLO_ADMIN")) {
        return respuestaAdminError(
          "SOLO_ADMIN",
          "Solo los administradores pueden modificar permisos.",
          403,
        );
      }
      if (error.code === PG_FK_VIOLATION) {
        return respuestaAdminError(
          "DATOS_INVALIDOS",
          "El usuario, la marca o el permiso indicado no existe.",
          400,
        );
      }
      throw error;
    }

    const detalle = await leerDetalleUsuario(supabase, id);
    if (!detalle) {
      return respuestaAdminError("NO_ENCONTRADO", "No existe un usuario con ese id.", 404);
    }
    return responderValidado(UsuarioDetalleResponseSchema, detalle);
  } catch (err) {
    return errorInterno("PUT /api/admin/usuarios/[id]/permisos", err);
  }
});
