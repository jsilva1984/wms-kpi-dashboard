import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerHistorial,
  puedeUsarPrecios,
  responderExcepcionPrecios,
  responderValidadoPrecios,
  sinPermisoPrecios,
} from "@/lib/precios/servidor";
import { HistorialPreciosResponseSchema } from "@/schemas/precios/precios";

/** GET /api/precios/transferencias — últimas transferencias registradas. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeUsarPrecios(sesion)) return sinPermisoPrecios();
  try {
    return responderValidadoPrecios("GET transferencias", HistorialPreciosResponseSchema, await leerHistorial(supabase));
  } catch (err) {
    return responderExcepcionPrecios("GET transferencias", err);
  }
});
