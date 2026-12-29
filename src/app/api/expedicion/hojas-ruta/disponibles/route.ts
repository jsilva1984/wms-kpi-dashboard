import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidado } from "@/lib/expedicion/etiquetasServidor";
import {
  leerDisponibles,
  puedeUsarHojas,
  responderErrorHojas,
  responderExcepcionHojas,
  sinPermisoHojas,
} from "@/lib/expedicion/hojasServidor";
import { DisponiblesQuerySchema, DisponiblesResponseSchema } from "@/schemas/expedicion/hojasRuta";

/** GET ?local=1017[&hoja=12] → `DisponiblesResponse`: lo que se puede poner en una hoja de ese local. */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarHojas(sesion)) return sinPermisoHojas();
  const params = req.nextUrl.searchParams;
  const q = DisponiblesQuerySchema.safeParse({ local: params.get("local") ?? "", hoja: params.get("hoja") ?? undefined });
  if (!q.success) {
    const deHoja = q.error.issues[0]?.path[0] === "hoja";
    return responderErrorHojas("INVALIDO", deHoja ? "Hoja de ruta inválida." : (q.error.issues[0]?.message ?? "Local inválido."));
  }
  try {
    const datos = await leerDisponibles(supabase, q.data.local, q.data.hoja);
    return responderValidado("GET hojas-ruta/disponibles", DisponiblesResponseSchema, datos);
  } catch (err) {
    return responderExcepcionHojas("GET hojas-ruta/disponibles", err);
  }
});
