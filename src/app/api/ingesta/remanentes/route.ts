import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderEjecucion } from "@/lib/ingesta/rutas";
import { ejecutarActualizacionRemanentes } from "@/lib/remanentes/ingesta";

/** ~8 pedidos de 18 a 35 s (de a 3 en paralelo) + carga. */
export const maxDuration = 300;

/** POST /api/ingesta/remanentes (sin body). Permiso `remanentes.actualizar`. → `Ejecucion` o `IngestaError`. */
export const POST = conPermiso("remanentes.actualizar", async (_req, { supabase }) => {
  await connection();
  return responderEjecucion("remanentes", () => ejecutarActualizacionRemanentes(supabase));
});
