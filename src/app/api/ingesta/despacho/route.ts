import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { ejecutarActualizacionDespacho } from "@/lib/despacho/ingesta";
import { responderEjecucion } from "@/lib/ingesta/rutas";

/** Tres lecturas del WMS en paralelo (la más lenta ~35 s) + carga: ~1 a 1,5 min. */
export const maxDuration = 300;

/**
 * POST /api/ingesta/despacho (sin body): lee Bandeja comercial, Pre despacho y la marca de los
 * contenedores y reemplaza la foto de Pendiente de Despacho. Permiso `despacho.actualizar`
 * (la RPC también lo valida). Responde `Ejecucion` (200) o `IngestaError`.
 */
export const POST = conPermiso("despacho.actualizar", async (_req, { supabase }) => {
  await connection();
  return responderEjecucion("despacho", () => ejecutarActualizacionDespacho(supabase));
});
