import { connection } from "next/server";
import { z } from "zod";

import { conPermiso } from "@/lib/auth/sesion";
import { coleccionesDesdeLineas } from "@/lib/carga-inicial/calcular";
import { leerLineas, responderErrorRpc, ultimaActualizacion } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerPaginado } from "@/lib/maestros/supabase";
import { ColeccionesResponseSchema } from "@/schemas/carga-inicial/carga-inicial";

export const maxDuration = 60;

const ArticuloSchema = z.object({ articulo: z.string(), observacion: z.string() });

/**
 * GET /api/carga-inicial/colecciones[?marca=] → `ColeccionesResponse`: líneas de Carga Inicial
 * agrupadas por colección (artículos master de Carga Datos), marca, curva, grupo y temporada.
 */
export const GET = conPermiso("carga_inicial.colecciones", async (_req, { supabase, marcaIds }) => {
  await connection();
  try {
    const [lineas, maestros, actualizadoEn] = await Promise.all([
      leerLineas(supabase, marcaIds),
      leerPaginado("carga_inicial_articulos_master", ArticuloSchema, (desde, hasta) =>
        supabase.from("carga_inicial_articulos_master").select("articulo, observacion").order("id").range(desde, hasta),
      ),
      ultimaActualizacion(supabase),
    ]);
    const { filas, articulosPorColeccion } = coleccionesDesdeLineas(lineas, maestros);
    return responderValidadoEn("carga_inicial", "GET colecciones", ColeccionesResponseSchema, {
      actualizadoEn,
      filas,
      articulosPorColeccion,
    });
  } catch (err) {
    return responderErrorRpc("GET colecciones", err);
  }
});
