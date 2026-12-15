/**
 * Helpers puros de Status Remanentes (sin React). Reusa las sumas, completitud y formatos de
 * Carga Inicial; acá solo cambia la consolidación: por (marca, archivo) en vez de (marca, curva).
 */

import {
  acumular,
  comparar,
  nuevasMetricas,
  type MetricasCI,
  type PorGrupo,
} from "@/components/carga-inicial/comunes";

export type FilaRemBase = MetricasCI & { marca: string; archivo: string; grupo: string };

export type MarcaArchivo = MetricasCI & { marca: string; archivo: string; clave: string };

export const claveMarcaArchivo = (marca: string, archivo: string): string => `${marca}\u0000${archivo}`;

/**
 * Consolida por (marca, archivo). Orden: marcas por pedidas desc (desempate alfabético);
 * dentro de cada marca, archivos alfabéticos.
 */
export function consolidarMarcaArchivo(filas: readonly FilaRemBase[]): MarcaArchivo[] {
  const mapa = new Map<string, MarcaArchivo>();
  const porMarca = new Map<string, number>();
  for (const f of filas) {
    const clave = claveMarcaArchivo(f.marca, f.archivo);
    let ma = mapa.get(clave);
    if (!ma) {
      ma = { marca: f.marca, archivo: f.archivo, clave, ...nuevasMetricas() };
      mapa.set(clave, ma);
    }
    acumular(ma, f);
    porMarca.set(f.marca, (porMarca.get(f.marca) ?? 0) + f.pedidas);
  }
  return [...mapa.values()].sort(
    (a, b) =>
      (a.marca === b.marca
        ? 0
        : (porMarca.get(b.marca) ?? 0) - (porMarca.get(a.marca) ?? 0) || comparar(a.marca, b.marca)) ||
      comparar(a.archivo, b.archivo)
  );
}

/** Desglose por grupo de las filas de una (marca, archivo), orden pedidas desc. */
export function desglosePorGrupoArchivo(
  filas: readonly FilaRemBase[],
  marca: string,
  archivo: string
): PorGrupo[] {
  const mapa = new Map<string, PorGrupo>();
  for (const f of filas) {
    if (f.marca !== marca || f.archivo !== archivo) continue;
    let g = mapa.get(f.grupo);
    if (!g) {
      g = { grupo: f.grupo, ...nuevasMetricas() };
      mapa.set(f.grupo, g);
    }
    acumular(g, f);
  }
  return [...mapa.values()].sort((a, b) => b.pedidas - a.pedidas || comparar(a.grupo, b.grupo));
}

/** Consolidado marca · archivo · grupo (para la hoja "Por grupo" del Excel). */
export function consolidarMarcaArchivoGrupo(
  filas: readonly FilaRemBase[]
): (MetricasCI & { marca: string; archivo: string; grupo: string })[] {
  const salida: (MetricasCI & { marca: string; archivo: string; grupo: string })[] = [];
  for (const ma of consolidarMarcaArchivo(filas)) {
    for (const g of desglosePorGrupoArchivo(filas, ma.marca, ma.archivo)) {
      salida.push({ marca: ma.marca, archivo: ma.archivo, ...g });
    }
  }
  return salida;
}
