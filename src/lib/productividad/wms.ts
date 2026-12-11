// Solo servidor.

import { armarFilasCarga, type FilaWmsProductividad } from "@/lib/produccion/calcular";
import { enParalelo } from "@/lib/produccion/ingesta";
import { leerMarcasWms, leerProductividad } from "@/lib/produccion/wms";
import type { SesionWms } from "@/lib/wms/cliente";
import {
  ARTICULOS,
  GRUPO_WMS_DE_ARTICULO,
  type Articulo,
  type FilaProductividadCd,
} from "@/schemas/productividad/base";

/**
 * Lectura del WMS para Productividad del CD: por cada artículo (grupo A / C / B) el total
 * (marca "") y cada marca de `producto/distinct_marca`. "Sin marca" = total − Σ marcas por
 * (fecha, usuario, tipo_proceso) dentro del mismo artículo (`armarFilasCarga`, como Producción).
 * Validación Zod de la respuesta y limpieza de nombres: `leerProductividad` (src/lib/produccion/wms.ts).
 */

/** Consultas al WMS simultáneas en total (cada una tarda 5–25 s). */
export const CONSULTAS_EN_PARALELO = 3;

/** Avance de la lectura: consultas terminadas / total y marcas leídas. */
export type ProgresoLectura = { hechas: number; total: number; marcas: number };

/**
 * Filas de carga de un artículo a partir del total y de cada marca. Un total vacío
 * (p. ej. sin Shoes ese día) no es error: devuelve solo lo que haya. Puro.
 */
export function filasDeArticulo(
  articulo: Articulo,
  total: readonly FilaWmsProductividad[],
  porMarca: ReadonlyMap<string, readonly FilaWmsProductividad[]>,
): FilaProductividadCd[] {
  return armarFilasCarga(total, porMarca).map((f) => ({
    fecha: f.fecha,
    usuario: f.usuario,
    marca_wms: f.marca_wms,
    tipo_proceso: f.tipo_proceso,
    articulo,
    unidades: f.cantidad,
  }));
}

type Consulta = { articulo: Articulo; marca: string };

/**
 * Productividad del CD en [desde, hasta] (días cerrados) para Ropa, Shoes y Materiales.
 * 3 × (1 + marcas) consultas, hasta CONSULTAS_EN_PARALELO a la vez. Un tramo sin actividad
 * devuelve [] (el día se confirma igual con 0 filas). Errores del WMS → `WmsError`.
 */
export async function leerTramoProductividad(
  sesion: SesionWms,
  desde: string,
  hasta: string,
  onProgreso?: (p: ProgresoLectura) => void,
): Promise<FilaProductividadCd[]> {
  const marcas = await leerMarcasWms(sesion);

  const consultas: Consulta[] = ARTICULOS.flatMap((articulo) =>
    ["", ...marcas].map((marca) => ({ articulo, marca })),
  );
  const total = consultas.length;
  onProgreso?.({ hechas: 0, total, marcas: marcas.length });

  // Al primer error las demás consultas pendientes no se lanzan (el resultado se descarta).
  let fallo = false;
  let hechas = 0;
  const resultados = await enParalelo(consultas, CONSULTAS_EN_PARALELO, async (c) => {
    if (fallo) return [];
    try {
      const filas = await leerProductividad(sesion, desde, hasta, c.marca, GRUPO_WMS_DE_ARTICULO[c.articulo]);
      hechas++;
      onProgreso?.({ hechas, total, marcas: marcas.length });
      return filas;
    } catch (err) {
      fallo = true;
      throw err;
    }
  });

  // Agrupa por artículo: total (marca "") + mapa marca → filas.
  const salida: FilaProductividadCd[] = [];
  for (const articulo of ARTICULOS) {
    let totalArticulo: readonly FilaWmsProductividad[] = [];
    const porMarca = new Map<string, readonly FilaWmsProductividad[]>();
    for (let i = 0; i < consultas.length; i++) {
      const c = consultas[i];
      if (c === undefined || c.articulo !== articulo) continue;
      const filas = resultados[i] ?? [];
      if (c.marca === "") totalArticulo = filas;
      else porMarca.set(c.marca, filas);
    }
    for (const f of filasDeArticulo(articulo, totalArticulo, porMarca)) salida.push(f);
  }
  return salida;
}
