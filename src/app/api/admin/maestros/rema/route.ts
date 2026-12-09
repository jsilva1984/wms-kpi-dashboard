import { connection } from "next/server";

import { leerBody } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import {
  PG_UNIQUE,
  pedidoDeQuery,
  responderEscritura,
  respuestaErrorMaestros,
} from "@/lib/maestros/http";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { AgregarRemaInputSchema } from "@/schemas/maestros/maestros";

export const maxDuration = 60;

/** POST /api/admin/maestros/rema — `AgregarRemaInput`. Duplicado → 409 YA_EXISTE. */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "POST /api/admin/maestros/rema";
  const body = await leerBody(req, AgregarRemaInputSchema);
  if (!body.ok) return body.respuesta;
  const { pedido, nota } = body.data;

  try {
    const { error } = await supabase
      .from("pedidos_rema_manual")
      .insert({ pedido, nota: nota ?? null });
    if (error) {
      if (error.code === PG_UNIQUE) {
        return respuestaAdminError("YA_EXISTE", `El pedido ${pedido} ya está marcado como REMA.`, 409);
      }
      throw new ErrorSupabase("insertar pedidos_rema_manual", error);
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  return responderEscritura(supabase, contexto, `Pedido ${pedido} marcado como REMA.`);
});

/** DELETE /api/admin/maestros/rema?pedido= — 404 si no estaba marcado. */
export const DELETE = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "DELETE /api/admin/maestros/rema";
  const q = pedidoDeQuery(req);
  if (!q.ok) return q.respuesta;

  try {
    const { data, error } = await supabase
      .from("pedidos_rema_manual")
      .delete()
      .eq("pedido", q.pedido)
      .select("pedido");
    if (error) throw new ErrorSupabase("borrar pedidos_rema_manual", error);
    if (!data || data.length === 0) {
      return respuestaAdminError(
        "NO_ENCONTRADO",
        `El pedido ${q.pedido} no estaba marcado como REMA.`,
        404,
      );
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  return responderEscritura(supabase, contexto, `Pedido ${q.pedido} quitado de REMA manual.`);
});
