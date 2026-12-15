import { connection } from "next/server";
import { z } from "zod";

import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { responder, responderErrorRpc } from "@/lib/remanentes/rutas";
import { BorrarPedidoRemResponseSchema } from "@/schemas/remanentes/remanentes";

/** DELETE ?numero=… → `{ borradas }` (también saca la marca de oculto). Permiso `remanentes.eliminar`. */
export const DELETE = conPermiso("remanentes.eliminar", async (req, { supabase }) => {
  await connection();
  const numero = req.nextUrl.searchParams.get("numero")?.trim();
  if (!numero) return responder("DATOS_INVALIDOS", "Falta el número de pedido.", 400);
  try {
    const n = await llamarRpc(supabase, "remanentes_eliminar_pedido", { p_numero: numero });
    return responderValidadoEn("remanentes", "DELETE pedido", BorrarPedidoRemResponseSchema, { borradas: z.number().int().parse(n) });
  } catch (err) {
    return responderErrorRpc("DELETE pedido remanentes", err);
  }
});
