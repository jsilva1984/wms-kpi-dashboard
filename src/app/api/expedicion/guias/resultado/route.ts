import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerCuerpoGuias,
  puedeGuias,
  registrarResultado,
  responderExcepcionGuias,
  responderGuias,
  sinPermisoGuias,
} from "@/lib/expedicion/guiasServidor";
import type { Permiso } from "@/schemas/auth/permisos";
import { ResultadoGuiasBodySchema, ResultadoGuiasResponseSchema, type ResultadoGuiasBody } from "@/schemas/expedicion/guias";

const PERMISO: Record<ResultadoGuiasBody["tipo"], Permiso> = {
  impresion: "expedicion.para_imprimir",
  reimpresion: "expedicion.guias_impresas",
  manual: "expedicion.marcar_impresas",
};

/** POST `ResultadoGuiasBody` → registra cómo salió la impresión → `{ registradas }`. */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const cuerpo = await leerCuerpoGuias(req, ResultadoGuiasBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  if (!puedeGuias(sesion, PERMISO[cuerpo.valor.tipo])) return sinPermisoGuias();
  try {
    return responderGuias("POST guias/resultado", ResultadoGuiasResponseSchema, await registrarResultado(supabase, cuerpo.valor));
  } catch (err) {
    return responderExcepcionGuias("POST guias/resultado", err);
  }
});
