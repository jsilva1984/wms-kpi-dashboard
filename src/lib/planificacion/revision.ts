// Reglas puras de "Pedidos en revisión" (Planeamiento F2.1). Sin I/O: se testean en revision.test.ts.

import type { PedidoEnRevision } from "@/schemas/planificacion/revision";

/**
 * Separa las filas cuyo pedido está en revisión. Devuelve las visibles (mismo orden) y cuántas se ocultaron.
 * La comparación es exacta (el pedido se guarda igual que en el WMS).
 */
export function separarPorRevision<T extends { pedido: string }>(
  filas: readonly T[],
  enRevision: ReadonlySet<string>,
): { visibles: T[]; ocultas: number } {
  if (enRevision.size === 0) return { visibles: [...filas], ocultas: 0 };
  const visibles = filas.filter((f) => !enRevision.has(f.pedido));
  return { visibles, ocultas: filas.length - visibles.length };
}

/** Primer pedido de `lineas` que está en revisión (en el orden de `lineas`), o null. */
export function primerPedidoEnRevision(
  lineas: readonly { pedido: string }[],
  enRevision: ReadonlySet<string>,
): string | null {
  return lineas.find((l) => enRevision.has(l.pedido))?.pedido ?? null;
}

export const mensajePedidoEnRevision = (pedido: string) =>
  `El pedido ${pedido} está en revisión: sacalo de revisión para planificarlo.`;

/** Fila de `planificar_grt_revision` → contrato. */
export type FilaRevision = {
  pedido: string;
  motivo: string | null;
  creado_por_email: string | null;
  creado_en: string;
};

export const aPedidoEnRevision = (f: FilaRevision): PedidoEnRevision => ({
  pedido: f.pedido,
  motivo: f.motivo,
  creadoPor: f.creado_por_email,
  creadoEn: new Date(f.creado_en).toISOString(),
});

/** Más nuevos primero; a igual fecha, por pedido (orden estable). */
export function ordenarRevision(pedidos: readonly PedidoEnRevision[]): PedidoEnRevision[] {
  return [...pedidos].sort((a, b) => b.creadoEn.localeCompare(a.creadoEn) || a.pedido.localeCompare(b.pedido));
}
