import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { puedeArmarPre, responder, responderErrorPre, sinPermisoPre } from "@/lib/predespacho/rutas";
import { validar } from "@/lib/predespacho/servidor";
import { ValidarBodySchema, ValidarResponseSchema } from "@/schemas/predespacho/predespacho";

export const maxDuration = 120;

/** POST `ValidarBody` → estado de cada contenedor en el Pre despacho del WMS (solo lectura). */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, ValidarBodySchema);
  if (!leido.ok) return leido.respuesta;
  const { origen, clienteId } = leido.datos;
  if (!puedeArmarPre(sesion, origen)) return sinPermisoPre(origen, "armar");
  if (origen === "remanentes" && clienteId === undefined) return responder("DATOS_INVALIDOS", "Elegí el cliente destino.", 400);
  try {
    const contenedores = await validar(
      supabase,
      [...new Set(leido.datos.contenedores)],
      origen === "remanentes" && clienteId !== undefined ? { origen, clienteId } : { origen: "despacho" },
    );
    return responderValidadoEn("predespacho", "POST validar", ValidarResponseSchema, { contenedores });
  } catch (err) {
    return responderErrorPre("POST validar", err);
  }
});
