import { connection, type NextRequest } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { responderError } from "@/lib/datos/http";
import { responderEjecucion, responderIngestaError } from "@/lib/ingesta/rutas";
import { diasDelRango, rangoActualizar } from "@/lib/produccion/calcular";
import { ejecutarIngestaProduccion } from "@/lib/produccion/ingesta";
import { permisosProduccion } from "@/lib/produccion/permisos";
import { hoyArgentina } from "@/lib/reglas/ecom";
import {
  DIAS_MAX_POR_IMPORTACION,
  RangoProduccionSchema,
  type RangoProduccion,
} from "@/schemas/produccion/produccion";

/** La lectura (total + una consulta por marca del WMS) puede tardar varios minutos. */
export const maxDuration = 300;

type CuerpoLeido =
  | { ok: true; rango: RangoProduccion | null }
  | { ok: false; respuesta: Response };

/** Body vacío → null (Actualizar). Con body → `RangoProduccion` validado (Importar). */
async function leerCuerpo(req: NextRequest): Promise<CuerpoLeido> {
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return { ok: false, respuesta: responderError("DATOS_INVALIDOS", "No se pudo leer el cuerpo.", 400) };
  }
  if (texto.trim() === "") return { ok: true, rango: null };

  let json: unknown;
  try {
    json = JSON.parse(texto) as unknown;
  } catch {
    return { ok: false, respuesta: responderError("DATOS_INVALIDOS", "El cuerpo no es JSON válido.", 400) };
  }
  const parsed = RangoProduccionSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: responderError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400),
    };
  }
  return { ok: true, rango: parsed.data };
}

/**
 * POST /api/ingesta/produccion
 *  - Sin body (Actualizar, permiso `produccion.actualizar`): día hábil anterior .. hoy (AR).
 *  - Con body `{ desde, hasta }` dentro de los últimos 30 días AR (Actualizar 7/14/30 días):
 *    alcanza con `produccion.actualizar` o `produccion.importar`.
 *  - Con body fuera de esa ventana (Importar): `produccion.importar`.
 *  Con body: máx DIAS_MAX_POR_IMPORTACION días por llamada (la UI parte rangos más largos).
 * Responde `Ejecucion` (200) o `IngestaError`; body inválido → 400 `{ error: "DATOS_INVALIDOS", mensaje }`.
 */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();

  const leido = await leerCuerpo(req);
  if (!leido.ok) return leido.respuesta;

  const hoy = hoyArgentina();
  const permisos = permisosProduccion(leido.rango, hoy);
  if (!permisos.some((p) => puede(sesion, p))) {
    return responderIngestaError(
      {
        error: "SIN_PERMISO",
        mensaje: permisos.includes("produccion.actualizar")
          ? "No tenés permiso para actualizar Producción."
          : "No tenés permiso para importar Producción.",
      },
      403,
    );
  }

  const rango = leido.rango ?? rangoActualizar(hoy);
  if (diasDelRango(rango.desde, rango.hasta) > DIAS_MAX_POR_IMPORTACION) {
    return responderError(
      "DATOS_INVALIDOS",
      `El rango no puede superar ${DIAS_MAX_POR_IMPORTACION} días por importación.`,
      400,
    );
  }

  return responderEjecucion("produccion", () => ejecutarIngestaProduccion(supabase, rango));
});
