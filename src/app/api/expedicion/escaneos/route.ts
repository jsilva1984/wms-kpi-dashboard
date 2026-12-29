import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerEscaneos,
  puedeVerEscaneos,
  responderErrorControl,
  responderExcepcionControl,
} from "@/lib/expedicion/controlServidor";
import { responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { EscaneosQuerySchema, EscaneosResponseSchema } from "@/schemas/expedicion/controlBultos";

/** GET ?desde=&hasta= (YYYY-MM-DD) → `EscaneosResponse`: controles por día argentino de inicio. */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerEscaneos(sesion)) {
    return responderErrorControl("SIN_PERMISO", "No tenés permiso para ver el Histórico de Escaneos.");
  }
  const params = req.nextUrl.searchParams;
  const q = EscaneosQuerySchema.safeParse({ desde: params.get("desde") ?? "", hasta: params.get("hasta") ?? "" });
  if (!q.success) return responderErrorControl("INVALIDO", q.error.issues[0]?.message ?? "Fechas inválidas.");
  try {
    return responderValidado("GET escaneos", EscaneosResponseSchema, await leerEscaneos(supabase, q.data.desde, q.data.hasta));
  } catch (err) {
    return responderExcepcionControl("GET escaneos", err);
  }
});
