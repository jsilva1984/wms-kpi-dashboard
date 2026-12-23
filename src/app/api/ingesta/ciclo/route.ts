import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { ejecutarActualizacionCiclo } from "@/lib/ciclo/ingesta";
import { responderEjecucion } from "@/lib/ingesta/rutas";

export const maxDuration = 300;

/**
 * POST /api/ingesta/ciclo (sin body): actualización incremental del Ciclo del pedido. Permiso `ciclo.actualizar`
 * (la RPC también lo valida). Responde `Ejecucion` (200) o `IngestaError`.
 */
export const POST = conPermiso("ciclo.actualizar", async (_req, { supabase }) => {
  await connection();
  return responderEjecucion("ciclo", () => ejecutarActualizacionCiclo(supabase));
});
