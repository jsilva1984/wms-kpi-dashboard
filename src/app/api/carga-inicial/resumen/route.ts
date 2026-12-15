import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conPermiso } from "@/lib/auth/sesion";
import { resumenDesdeLineas } from "@/lib/carga-inicial/calcular";
import { leerLineas, responderErrorRpc, ultimaActualizacion } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { ResumenCIResponseSchema } from "@/schemas/carga-inicial/carga-inicial";

export const maxDuration = 60;

/**
 * GET /api/carga-inicial/resumen[?marca=] → `ResumenCIResponse`: agregado por marca · curva ·
 * grupo · temporada y totales por pedido de las marcas con `carga_inicial.resumen`.
 */
export const GET = conPermiso("carga_inicial.resumen", async (_req, { sesion, supabase, marcaIds }) => {
  await connection();
  try {
    const [lineas, actualizadoEn] = await Promise.all([leerLineas(supabase, marcaIds), ultimaActualizacion(supabase)]);
    const { filas, archivos } = resumenDesdeLineas(lineas);
    return responderValidadoEn("carga_inicial", "GET resumen", ResumenCIResponseSchema, {
      actualizadoEn,
      filas,
      archivos,
      puedeEliminar: puede(sesion, "carga_inicial.eliminar"),
    });
  } catch (err) {
    return responderErrorRpc("GET resumen", err);
  }
});
