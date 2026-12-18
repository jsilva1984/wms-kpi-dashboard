import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { puedeEjecutarPre, responderErrorPre, sinPermisoPre } from "@/lib/predespacho/rutas";
import { corregirContenedores } from "@/lib/predespacho/servidor";
import { CorregirBodySchema, CorregirResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 300;

/**
 * POST `CorregirBody` (confirmacion: "CORREGIR") → ESCRIBE en el WMS (solo remanentes): cierra ("_A" → "_C") y/o asigna
 * el local elegido a los contenedores que no figuran en Pre despacho, y revalida todos contra el destino.
 * Responde `CorregirResponse`.
 */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, CorregirBodySchema);
  if (!leido.ok) return leido.respuesta;
  if (!puedeEjecutarPre(sesion, "remanentes")) return sinPermisoPre("remanentes", "ejecutar");
  try {
    return responderValidadoEn("predespacho", "POST corregir", CorregirResponseSchema, await corregirContenedores(supabase, leido.datos));
  } catch (err) {
    return responderErrorPre("POST corregir", err);
  }
});
