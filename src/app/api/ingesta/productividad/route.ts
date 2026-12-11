import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderEjecucion } from "@/lib/ingesta/rutas";
import { diasDelRango } from "@/lib/produccion/calcular";
import { ejecutarActualizacionProductividad } from "@/lib/productividad/ingesta";
import { datosInvalidos, leerCuerpo } from "@/lib/productividad/rutas";
import { hoyArgentina } from "@/lib/reglas/ecom";
import {
  DIAS_POR_TRAMO_MAX,
  TramoProductividadSchema,
} from "@/schemas/productividad/productividad";

/** 3 artículos × (total + una consulta por marca del WMS): puede tardar varios minutos. */
export const maxDuration = 300;

/**
 * POST /api/ingesta/productividad — body `TramoProductividad` { desde, hasta }:
 * días cerrados (hasta < hoy AR), máx DIAS_POR_TRAMO_MAX días. Permiso `productividad.actualizar`
 * (la RPC también lo valida). Responde `Ejecucion` (200) o `IngestaError`
 * (YA_CARGADO 409 si algún día ya estaba cargado); body inválido → 400 DATOS_INVALIDOS.
 */
export const POST = conPermiso("productividad.actualizar", async (req, { supabase }) => {
  await connection();

  const leido = await leerCuerpo(req, TramoProductividadSchema);
  if (!leido.ok) return leido.respuesta;
  const tramo = leido.datos;

  if (diasDelRango(tramo.desde, tramo.hasta) > DIAS_POR_TRAMO_MAX) {
    return datosInvalidos(`El tramo no puede superar ${DIAS_POR_TRAMO_MAX} días.`);
  }
  if (tramo.hasta >= hoyArgentina()) {
    return datosInvalidos("Solo se cargan días cerrados (hasta ayer).");
  }

  return responderEjecucion("productividad", () =>
    ejecutarActualizacionProductividad(supabase, tramo),
  );
});
