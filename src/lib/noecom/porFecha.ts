import type { Sumas } from "@/schemas/noecom/noecom";

/**
 * Por Fecha (spec §6.2): después de filtrar en el navegador se consolida por (fecha, marca).
 * Canal, grupo y tipo solo filtran: no son columnas. Pendientes y eficiencias se derivan
 * de las sumas con `metricas()`.
 */

export type FilaFechaMarca = Sumas & { fecha: string | null; marcaId: string };

type FilaEntrada = Sumas & { fecha: string | null; marcaId: string };

/** Suma por (fecha, marca). Orden: fecha desc (null al final), luego uni desc, luego marcaId. */
export function consolidarPorFecha(filas: readonly FilaEntrada[]): FilaFechaMarca[] {
  const acc = new Map<string, FilaFechaMarca>();
  for (const f of filas) {
    const clave = `${f.fecha ?? ""}|${f.marcaId}`;
    const actual = acc.get(clave);
    if (actual) {
      actual.uni += f.uni;
      actual.pick += f.pick;
      actual.sep += f.sep;
    } else {
      acc.set(clave, { fecha: f.fecha, marcaId: f.marcaId, uni: f.uni, pick: f.pick, sep: f.sep });
    }
  }
  return [...acc.values()].sort(compararFechaDesc);
}

function compararFechaDesc(a: FilaFechaMarca, b: FilaFechaMarca): number {
  if (a.fecha !== b.fecha) {
    if (a.fecha === null) return 1;
    if (b.fecha === null) return -1;
    return a.fecha < b.fecha ? 1 : -1;
  }
  return b.uni - a.uni || a.marcaId.localeCompare(b.marcaId);
}

/** Subtotal (sumas) de las filas; eficiencias con `metricas(subtotal(filas))`. */
export function subtotal(filas: readonly Sumas[]): Sumas {
  return filas.reduce<Sumas>(
    (t, f) => ({ uni: t.uni + f.uni, pick: t.pick + f.pick, sep: t.sep + f.sep }),
    { uni: 0, pick: 0, sep: 0 },
  );
}
