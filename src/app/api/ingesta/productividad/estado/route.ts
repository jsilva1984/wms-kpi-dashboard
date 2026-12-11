import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import {
  leerEjecucionesDelModulo,
  responderIngestaError,
  responderValidado,
  tieneAlgunPermiso,
} from "@/lib/ingesta/rutas";
import { llamarRpc } from "@/lib/maestros/supabase";
import { EstadoDiasRpcSchema } from "@/lib/productividad/mapear";
import {
  EstadoProductividadResponseSchema,
  type EstadoProductividadResponse,
} from "@/schemas/productividad/productividad";

/**
 * GET /api/ingesta/productividad/estado → `EstadoProductividadResponse`:
 * últimas ejecuciones del módulo (ok / en curso / error posterior a la última ok) +
 * `productividad_estado_dias()` (días cargados, pendientes, segundos por día).
 * Requiere algún permiso `productividad.*`; errores → `IngestaError`.
 */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();

  if (!tieneAlgunPermiso(sesion, "productividad")) {
    return responderIngestaError(
      { error: "SIN_PERMISO", mensaje: "No tenés permiso para ver Productividad del CD." },
      403,
    );
  }

  try {
    const [ejecuciones, diasCrudo] = await Promise.all([
      leerEjecucionesDelModulo(supabase, "productividad"),
      llamarRpc(supabase, "productividad_estado_dias", {}),
    ]);
    const dias = EstadoDiasRpcSchema.parse(diasCrudo);

    const cuerpo: EstadoProductividadResponse = {
      ...ejecuciones,
      ...dias,
      puedeActualizar: puede(sesion, "productividad.actualizar"),
    };
    return responderValidado(EstadoProductividadResponseSchema, cuerpo);
  } catch (err) {
    console.error("[ingesta] GET estado productividad:", err);
    return responderIngestaError(
      { error: "ERROR_INTERNO", mensaje: "Ocurrió un error inesperado. Intentá de nuevo." },
      500,
    );
  }
});
