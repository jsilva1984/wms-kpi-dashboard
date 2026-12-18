import { connection } from "next/server";

import { leerBody } from "@/lib/admin/http";
import { conAdmin } from "@/lib/auth/sesion";
import { responderConRecalculo, respuestaErrorMaestros } from "@/lib/maestros/http";
import { mensajeRemaLote, separarRema } from "@/lib/maestros/lote";
import { pedidosYaRema } from "@/lib/maestros/loteServidor";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { RemaLoteBodySchema, RemaLoteResponseSchema } from "@/schemas/maestros/lote";

export const maxDuration = 60;

/**
 * POST /api/admin/maestros/rema/lote — `RemaLoteBody`. Marca como REMA los que no estaban (con la misma nota);
 * los ya marcados se informan y no se tocan. Siempre recalcula derivados (aunque no haya nuevos: el contrato
 * pide `recalculo` y así la respuesta refleja el estado actual).
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "POST /api/admin/maestros/rema/lote";
  const body = await leerBody(req, RemaLoteBodySchema);
  if (!body.ok) return body.respuesta;
  const { pedidos, nota } = body.data;

  let agregados: string[];
  let yaEstaban: string[];
  try {
    ({ agregados, yaEstaban } = separarRema(pedidos, await pedidosYaRema(supabase, pedidos)));
    if (agregados.length > 0) {
      // ignoreDuplicates: si otro admin marcó alguno entre la lectura y el insert, no falla el lote entero.
      const { error } = await supabase
        .from("pedidos_rema_manual")
        .upsert(
          agregados.map((pedido) => ({ pedido, nota: nota || null })),
          { onConflict: "pedido", ignoreDuplicates: true },
        );
      if (error) throw new ErrorSupabase("insertar pedidos_rema_manual", error);
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  return responderConRecalculo(supabase, contexto, RemaLoteResponseSchema, (recalculo) => ({
    mensaje: mensajeRemaLote(agregados.length, yaEstaban.length),
    agregados,
    yaEstaban,
    recalculo,
  }));
});
