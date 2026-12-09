import { z } from "zod";

import {
  responderError,
  responderValidadoEn,
  rutaDatos,
  validarRangoFechas,
} from "@/lib/datos/http";
import { leerRpcPaginada } from "@/lib/datos/rpc";
import { llamarRpc } from "@/lib/maestros/supabase";
import {
  FechasProduccionRpcSchema,
  ordenarFilasProduccion,
  ResumenProduccionRowSchema,
} from "@/lib/produccion/mapear";
import {
  FiltrosProduccionSchema,
  ResumenProduccionResponseSchema,
  type ResumenProduccionResponse,
} from "@/schemas/produccion/produccion";

/**
 * GET /api/produccion/resumen?desde&hasta[&marca]
 * Cantidad y usuarios únicos por (fecha, tipo de proceso mapeado) sobre las marcas del usuario
 * + fechas con datos (sin filtros). Sin fechas = todo el histórico.
 * `conPermiso("produccion.resumen")` + `connection()` vía `rutaDatos`.
 */
export const GET = rutaDatos(
  "produccion",
  "produccion.resumen",
  "GET resumen",
  async (req, { supabase, marcaIds }) => {
    const sp = req.nextUrl.searchParams;
    const parsed = FiltrosProduccionSchema.safeParse({
      desde: sp.get("desde") || undefined,
      hasta: sp.get("hasta") || undefined,
    });
    if (!parsed.success) {
      return responderError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400);
    }
    const { desde, hasta } = parsed.data;
    const rangoInvalido = validarRangoFechas(desde, hasta);
    if (rangoInvalido) return rangoInvalido;

    const [filas, fechasCrudas] = await Promise.all([
      leerRpcPaginada(
        supabase,
        "produccion_resumen",
        { p_marcas: marcaIds, p_desde: desde ?? null, p_hasta: hasta ?? null },
        ResumenProduccionRowSchema,
      ),
      llamarRpc(supabase, "produccion_fechas", { p_marcas: marcaIds }),
    ]);

    const cuerpo: ResumenProduccionResponse = {
      filas: ordenarFilasProduccion(filas),
      fechasDisponibles: FechasProduccionRpcSchema.parse(fechasCrudas),
    };
    return responderValidadoEn("produccion", "GET resumen", ResumenProduccionResponseSchema, cuerpo);
  },
);
