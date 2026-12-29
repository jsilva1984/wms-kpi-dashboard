import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  leerDespachados,
  puedeVerDespachados,
  responderErrorHojas,
  responderExcepcionHojas,
} from "@/lib/expedicion/hojasServidor";
import { DespachadosQuerySchema, DespachadosResponseSchema } from "@/schemas/expedicion/hojasRuta";

/** GET ?desde=&hasta= (YYYY-MM-DD) → `DespachadosResponse`: interlocales despachados, por fecha. */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerDespachados(sesion)) {
    return responderErrorHojas("SIN_PERMISO", "No tenés permiso para ver el Histórico Despachados.");
  }
  const params = req.nextUrl.searchParams;
  const q = DespachadosQuerySchema.safeParse({ desde: params.get("desde") ?? "", hasta: params.get("hasta") ?? "" });
  if (!q.success) return responderErrorHojas("INVALIDO", q.error.issues[0]?.message ?? "Fechas inválidas.");
  try {
    return responderValidado("GET despachados", DespachadosResponseSchema, await leerDespachados(supabase, q.data.desde, q.data.hasta));
  } catch (err) {
    return responderExcepcionHojas("GET despachados", err);
  }
});
