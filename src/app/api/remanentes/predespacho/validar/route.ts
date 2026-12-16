import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { responderErrorPre } from "@/lib/predespacho/rutas";
import { validar } from "@/lib/predespacho/servidor";
import { ValidarBodySchema, ValidarResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 120;

/** POST `ValidarBody` → estado de cada contenedor en el Pre despacho del WMS (solo lectura). */
export const POST = conPermiso("remanentes.predespacho", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, ValidarBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    const contenedores = await validar(supabase, [...new Set(leido.datos.contenedores)], leido.datos.clienteId);
    return responderValidadoEn("predespacho", "POST validar", ValidarResponseSchema, { contenedores });
  } catch (err) {
    return responderErrorPre("POST validar", err);
  }
});
