import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { ejecutarActualizacionCargaInicial } from "@/lib/carga-inicial/ingesta";
import { responderEjecucion } from "@/lib/ingesta/rutas";

/** ~5 pedidos de 20 a 35 s (de a 3 en paralelo) + carga de ~13.000 líneas. */
export const maxDuration = 300;

/**
 * POST /api/ingesta/carga_inicial (sin body): lee del WMS todos los pedidos CI_<MARCA>_<TEMP> y
 * reemplaza esos pedidos. Permiso `carga_inicial.actualizar` (la RPC también lo valida).
 * Responde `Ejecucion` (200) o `IngestaError`.
 */
export const POST = conPermiso("carga_inicial.actualizar", async (_req, { supabase }) => {
  await connection();
  return responderEjecucion("carga_inicial", () => ejecutarActualizacionCargaInicial(supabase));
});
