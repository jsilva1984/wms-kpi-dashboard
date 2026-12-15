import { connection } from "next/server";
import { z } from "zod";

import { conPermiso } from "@/lib/auth/sesion";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { BorrarPedidoResponseSchema } from "@/schemas/carga-inicial/carga-inicial";

/**
 * DELETE /api/carga-inicial/pedidos?numero=… → `{ borradas }`: borra todas las líneas del pedido.
 * Permiso `carga_inicial.eliminar`. Si el WMS lo sigue listando, vuelve con el próximo Actualizar.
 */
export const DELETE = conPermiso("carga_inicial.eliminar", async (req, { supabase }) => {
  await connection();
  const numero = req.nextUrl.searchParams.get("numero")?.trim();
  if (!numero) return responder("DATOS_INVALIDOS", "Falta el número de pedido.", 400);
  try {
    const n = await llamarRpc(supabase, "carga_inicial_eliminar_pedido", { p_numero: numero });
    return responderValidadoEn("carga_inicial", "DELETE pedido", BorrarPedidoResponseSchema, {
      borradas: z.number().int().parse(n),
    });
  } catch (err) {
    return responderErrorRpc("DELETE pedido", err);
  }
});
