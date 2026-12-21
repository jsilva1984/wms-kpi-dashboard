import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  buscarPa,
  puedeUsarPrecios,
  responderErrorPrecios,
  responderExcepcionPrecios,
  responderValidadoPrecios,
  sinPermisoPrecios,
} from "@/lib/precios/servidor";
import { normalizarContenedor, PaDestinoResponseSchema } from "@/schemas/precios/precios";

/** GET /api/precios/pa?numero=PA… — datos del contenedor de destino (404 si no existe). Solo lectura. */
export const GET = conSesion(async (req: NextRequest, { sesion }) => {
  await connection();
  if (!puedeUsarPrecios(sesion)) return sinPermisoPrecios();
  const numero = normalizarContenedor(req.nextUrl.searchParams.get("numero") ?? "");
  if (!/^[A-Z]{2}\d{1,12}$/.test(numero)) return responderErrorPrecios("INVALIDO", "Número de contenedor inválido.");
  try {
    return responderValidadoPrecios("GET pa", PaDestinoResponseSchema, await buscarPa(numero));
  } catch (err) {
    return responderExcepcionPrecios("GET pa", err);
  }
});
