import { connection } from "next/server";

import { cambiarContrasena } from "@/lib/admin/altaServidor";
import { errorInterno, esUuid, idInvalido, leerBody, responderValidado } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { CambiarContrasenaInputSchema, ContrasenaCambiadaSchema } from "@/schemas/admin/admin";

/** PUT /api/admin/usuarios/[id]/contrasena — `CambiarContrasenaInputSchema`. La propia se cambia en /cuenta/contrasena. */
export const PUT = conAdmin<{ id: string }>(async (req, { sesion, supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();
  if (id === sesion.userId) {
    return respuestaAdminError("DATOS_INVALIDOS", "Tu contraseña se cambia desde tu cuenta.", 400);
  }
  const body = await leerBody(req, CambiarContrasenaInputSchema);
  if (!body.ok) return body.respuesta;
  try {
    const r = await cambiarContrasena(supabase, id, body.data.password);
    if (!r.ok) return respuestaAdminError(r.error, r.mensaje, r.status);
    return responderValidado(ContrasenaCambiadaSchema, { aviso: r.aviso });
  } catch (err) {
    return errorInterno("PUT /api/admin/usuarios/[id]/contrasena", err);
  }
});
