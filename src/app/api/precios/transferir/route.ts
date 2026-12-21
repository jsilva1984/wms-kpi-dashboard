import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerCuerpoPrecios,
  puedeUsarPrecios,
  responderExcepcionPrecios,
  responderValidadoPrecios,
  sinPermisoPrecios,
  transferir,
} from "@/lib/precios/servidor";
import { TransferirPreciosBodySchema, TransferirPreciosResponseSchema } from "@/schemas/precios/precios";

/** Hasta 300 transferencias en serie. */
export const maxDuration = 300;

/**
 * POST /api/precios/transferir — `TransferirPreciosBody`. ESCRITURA en el WMS: una llamada a `wms/transferir_sku`
 * por SKU (usuario del tablero), nunca se reintenta. Registra cada resultado en `precios_transferencias`.
 */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarPrecios(sesion)) return sinPermisoPrecios();
  const cuerpo = await leerCuerpoPrecios(req, TransferirPreciosBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    return responderValidadoPrecios(
      "POST transferir",
      TransferirPreciosResponseSchema,
      await transferir(supabase, cuerpo.valor.pa, cuerpo.valor.items),
    );
  } catch (err) {
    return responderExcepcionPrecios("POST transferir", err);
  }
});
