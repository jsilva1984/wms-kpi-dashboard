import { connection } from "next/server";

import { leerBody } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import {
  PG_FK,
  pedidoDeQuery,
  responderEscritura,
  respuestaErrorMaestros,
} from "@/lib/maestros/http";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { AsignarGrupoInputSchema } from "@/schemas/maestros/maestros";

export const maxDuration = 60;

/**
 * POST /api/admin/maestros/asignaciones — `AsignarGrupoInput`.
 * Upsert por `pedido`; grupo inexistente (FK) → 400 DATOS_INVALIDOS.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "POST /api/admin/maestros/asignaciones";
  const body = await leerBody(req, AsignarGrupoInputSchema);
  if (!body.ok) return body.respuesta;
  const { pedido, grupoId } = body.data;

  try {
    const { error } = await supabase
      .from("pedidos_grupo_cliente")
      .upsert({ pedido, grupo_id: grupoId }, { onConflict: "pedido" });
    if (error) {
      if (error.code === PG_FK) {
        return respuestaAdminError("DATOS_INVALIDOS", "El grupo elegido no existe.", 400);
      }
      throw new ErrorSupabase("upsert pedidos_grupo_cliente", error);
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  return responderEscritura(supabase, contexto, `Pedido ${pedido} asignado al grupo.`);
});

/** DELETE /api/admin/maestros/asignaciones?pedido= — 404 si no tenía asignación. */
export const DELETE = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "DELETE /api/admin/maestros/asignaciones";
  const q = pedidoDeQuery(req);
  if (!q.ok) return q.respuesta;

  try {
    const { data, error } = await supabase
      .from("pedidos_grupo_cliente")
      .delete()
      .eq("pedido", q.pedido)
      .select("pedido");
    if (error) throw new ErrorSupabase("borrar pedidos_grupo_cliente", error);
    if (!data || data.length === 0) {
      return respuestaAdminError(
        "NO_ENCONTRADO",
        `El pedido ${q.pedido} no tenía un grupo asignado a mano.`,
        404,
      );
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  return responderEscritura(
    supabase,
    contexto,
    `Se quitó la asignación manual del pedido ${q.pedido}.`,
  );
});
