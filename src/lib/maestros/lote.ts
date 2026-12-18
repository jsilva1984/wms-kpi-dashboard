// Reglas puras de los maestros en lote (Planeamiento F2.2 / F2.3). Sin I/O: se testean en lote.test.ts.

import type { AsignarLoteResultado } from "@/schemas/maestros/lote";

/** Tamaño de tanda para filtros `.in()` (el filtro va en la URL de PostgREST). */
export const TANDA_IN = 200;

/** Parte `xs` en tandas de hasta `n` (n ≥ 1), en orden. */
export function enTandas<T>(xs: readonly T[], n: number = TANDA_IN): T[][] {
  const tam = Math.max(1, Math.floor(n));
  const tandas: T[][] = [];
  for (let i = 0; i < xs.length; i += tam) tandas.push(xs.slice(i, i + tam));
  return tandas;
}

/* ---------------- REMA manual ---------------- */

/** Separa los pedidos a marcar de los que ya estaban marcados (respeta el orden de `pedidos`). */
export function separarRema(
  pedidos: readonly string[],
  yaMarcados: ReadonlySet<string>,
): { agregados: string[]; yaEstaban: string[] } {
  const agregados: string[] = [];
  const yaEstaban: string[] = [];
  for (const p of new Set(pedidos)) (yaMarcados.has(p) ? yaEstaban : agregados).push(p);
  return { agregados, yaEstaban };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function mensajeRemaLote(agregados: number, yaEstaban: number): string {
  const partes = [
    agregados === 0 ? "No se marcó ningún pedido nuevo como REMA" : `${plural(agregados, "pedido marcado", "pedidos marcados")} como REMA`,
  ];
  if (yaEstaban > 0) partes.push(`${plural(yaEstaban, "ya estaba", "ya estaban")} marcado${yaEstaban === 1 ? "" : "s"}`);
  return `${partes.join("; ")}.`;
}

/* ---------------- Asignar a grupo ---------------- */

/**
 * Clasifica cada pedido del lote (sin repetidos, en el orden recibido):
 *  - no está en `existentes` (grupo_pedidos) → `noExisten` (gana sobre cualquier asignación previa);
 *  - asignado a `grupoId` → `yaEnGrupo`;
 *  - asignado a otro grupo → `enOtroGrupo` con el nombre de ese grupo (o su id si no se conoce el nombre);
 *  - sin asignación → `nuevos`.
 * `guardados` queda en 0: lo completa quien escribe (ver `pedidosAGuardar`).
 */
export function clasificarAsignacion(
  pedidos: readonly string[],
  existentes: ReadonlySet<string>,
  asignacionActual: ReadonlyMap<string, string>,
  grupoId: string,
  nombreDeGrupo: ReadonlyMap<string, string>,
): AsignarLoteResultado {
  const r: AsignarLoteResultado = { nuevos: [], yaEnGrupo: [], enOtroGrupo: [], noExisten: [], guardados: 0 };
  for (const pedido of new Set(pedidos)) {
    if (!existentes.has(pedido)) {
      r.noExisten.push(pedido);
      continue;
    }
    const actual = asignacionActual.get(pedido);
    if (actual === undefined) r.nuevos.push(pedido);
    else if (actual === grupoId) r.yaEnGrupo.push(pedido);
    else r.enOtroGrupo.push({ pedido, grupo: nombreDeGrupo.get(actual) ?? actual });
  }
  return r;
}

/** Pedidos que se escriben: `nuevos` + (`reasignar` ? `enOtroGrupo` : nada). */
export function pedidosAGuardar(r: AsignarLoteResultado, reasignar: boolean): string[] {
  return reasignar ? [...r.nuevos, ...r.enOtroGrupo.map((e) => e.pedido)] : [...r.nuevos];
}

export function mensajeAsignarLote(r: AsignarLoteResultado, grupo: string, reasignar: boolean): string {
  const partes = [
    r.guardados === 0
      ? `No se asignó ningún pedido a ${grupo}`
      : `${plural(r.guardados, "pedido asignado", "pedidos asignados")} a ${grupo}`,
  ];
  if (r.yaEnGrupo.length > 0) partes.push(`${plural(r.yaEnGrupo.length, "ya estaba", "ya estaban")} en el grupo`);
  if (!reasignar && r.enOtroGrupo.length > 0) {
    partes.push(`${plural(r.enOtroGrupo.length, "quedó", "quedaron")} en otro grupo (sin reasignar)`);
  }
  if (r.noExisten.length > 0) partes.push(`${plural(r.noExisten.length, "no existe", "no existen")}`);
  return `${partes.join("; ")}.`;
}

export function mensajeQuitarLote(quitados: number, grupo: string | null): string {
  const base = `Se ${quitados === 1 ? "quitó" : "quitaron"} ${plural(quitados, "asignación manual", "asignaciones manuales")}`;
  return grupo ? `${base} del grupo ${grupo}.` : `${base}.`;
}
