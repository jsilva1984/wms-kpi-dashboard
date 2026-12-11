// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, IngestaFalla, progreso } from "@/lib/ingesta/ejecutar";
import { armarFilasCarga, type FilaWmsProductividad } from "@/lib/produccion/calcular";
import { leerMarcasWms, leerProductividad } from "@/lib/produccion/wms";
import { abrirSesionWms, WmsError } from "@/lib/wms/cliente";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";
import {
  FilaProductividadSchema,
  type FilaProductividad,
  type RangoProduccion,
} from "@/schemas/produccion/produccion";

/**
 * Ingesta de Producción (F6) por rango de fechas:
 *   ingesta_iniciar_produccion(desde, hasta) → login WMS → marcas del WMS →
 *   productividad total + por marca (hasta 3 consultas en paralelo) → "Sin marca" = total − Σ marcas →
 *   staging `productividad` en lotes de FILAS_POR_LOTE → ingesta_confirmar → `Ejecucion`.
 * Errores: mismo mapeo y `ingesta_fallar` que No Ecom / Ecom (`correrEjecucion`).
 */

const CONSULTAS_EN_PARALELO = 3;

/**
 * Ejecuta `tarea` sobre cada elemento con hasta `max` en paralelo; resultados en el mismo orden.
 * También lo usa Productividad del CD (src/lib/productividad/wms.ts).
 */
export async function enParalelo<T, R>(
  items: readonly T[],
  max: number,
  tarea: (item: T) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(items.length);
  let siguiente = 0;
  const trabajador = async (): Promise<void> => {
    while (siguiente < items.length) {
      const i = siguiente++;
      resultados[i] = await tarea(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, items.length) }, trabajador));
  return resultados;
}

/** Valida una fila de carga contra el contrato; si no cumple → ERROR_INTERNO (no se guarda nada). */
function validarFila(fila: FilaProductividad, ejecucionId: string): FilaProductividad {
  const parsed = FilaProductividadSchema.safeParse(fila);
  if (!parsed.success) {
    console.error("[ingesta] Fila de productividad inválida:", z.prettifyError(parsed.error));
    throw new IngestaFalla(500, {
      error: "ERROR_INTERNO",
      mensaje: `Una fila de productividad (${fila.fecha}, ${fila.usuario}, ${fila.tipo_proceso}) no cumple el contrato: no se guardó nada.`,
      ejecucionId,
    });
  }
  return parsed.data;
}

/**
 * Lee del WMS la productividad de `rango` y reemplaza en Supabase todas las filas de
 * `productividad` con fecha dentro del rango. Devuelve la `Ejecucion` final o lanza `IngestaFalla`.
 */
export async function ejecutarIngestaProduccion(
  supabase: SupabaseClient,
  rango: RangoProduccion,
): Promise<Ejecucion> {
  const { desde, hasta } = rango;
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_produccion", args: { p_desde: desde, p_hasta: hasta } },
    async (id) => {
      // Login al WMS y lista de marcas.
      await progreso(supabase, id, "Entrando al WMS…");
      const sesion = await abrirSesionWms();
      const marcas = await leerMarcasWms(sesion);

      // Total (marca "") + cada marca, hasta CONSULTAS_EN_PARALELO a la vez.
      await progreso(
        supabase,
        id,
        `Leyendo productividad de ${fmtEntero.format(marcas.length)} marcas…`,
      );
      const consultas: readonly string[] = ["", ...marcas];
      const [total = [], ...deMarcas] = await enParalelo(consultas, CONSULTAS_EN_PARALELO, (marca) =>
        leerProductividad(sesion, desde, hasta, marca),
      );
      if (total.length === 0) {
        throw new WmsError(
          "SIN_DATOS",
          `El WMS no devolvió productividad entre ${desde} y ${hasta}: no se reemplazó nada.`,
        );
      }

      const porMarca = new Map<string, readonly FilaWmsProductividad[]>(
        marcas.map((marca, i) => [marca, deMarcas[i] ?? []]),
      );
      const filas = armarFilasCarga(total, porMarca).map((f) => validarFila(f, id));

      // Staging en lotes de FILAS_POR_LOTE.
      await progreso(supabase, id, `Guardando ${fmtEntero.format(filas.length)} filas…`);
      await cargarTabla(supabase, id, "productividad", filas);

      return { productividad: filas.length };
    },
  );
}
