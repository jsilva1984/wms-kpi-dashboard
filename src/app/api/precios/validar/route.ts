import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerCuerpoPrecios,
  puedeUsarPrecios,
  responderExcepcionPrecios,
  responderValidadoPrecios,
  sinPermisoPrecios,
  validarSkus,
} from "@/lib/precios/servidor";
import { ValidarPreciosBodySchema, ValidarPreciosResponseSchema } from "@/schemas/precios/precios";

/** Hasta 300 SKU × (1 + PT) lecturas al WMS. */
export const maxDuration = 300;

/** POST /api/precios/validar — `ValidarPreciosBody` → PT de ingreso con stock de cada SKU. Solo lecturas. */
export const POST = conSesion(async (req, { sesion }) => {
  await connection();
  if (!puedeUsarPrecios(sesion)) return sinPermisoPrecios();
  const cuerpo = await leerCuerpoPrecios(req, ValidarPreciosBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidadoPrecios("POST validar", ValidarPreciosResponseSchema, await validarSkus(cuerpo.valor.items));
  } catch (err) {
    return responderExcepcionPrecios("POST validar", err);
  }
});
