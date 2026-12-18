import { z } from "zod";

import { RecalculoSchema } from "./maestros";

/**
 * CONTRATO — Planeamiento F2.2 / F2.3 · REMA manual y Asignar pedidos a grupo EN LOTE (doc §12.4 y §12.5).
 * Viven en Admin › Maestros (solo admin, `conAdmin`), junto a las altas de a un pedido que ya existen.
 * Tablas existentes: `pedidos_rema_manual(pedido pk, nota, …)` y `pedidos_grupo_cliente(pedido pk, grupo_id uuid → grupos_clientes, …)`.
 * Toda escritura termina con el recálculo de derivados No Ecom (`responderEscritura`), como las altas de a uno.
 */

export const MAX_PEDIDOS_POR_LOTE = 500;
const pedido = z.string().trim().min(1).max(50);

/** Lista pegada: separa por saltos de línea, comas, punto y coma, tabs o espacios; sin vacíos ni repetidos. */
export function pedidosDeTexto(texto: string): string[] {
  return [...new Set(texto.split(/[\s,;]+/).map((p) => p.trim()).filter(Boolean))];
}

const listaPedidos = z
  .array(pedido)
  .min(1, "Pegá al menos un pedido.")
  .max(MAX_PEDIDOS_POR_LOTE, `Hasta ${MAX_PEDIDOS_POR_LOTE} pedidos por vez.`)
  .transform((ps) => [...new Set(ps)]);

/* ---------------- REMA manual en lote ---------------- */

/** POST /api/admin/maestros/rema/lote — marca como REMA los que no estaban; los ya marcados se informan y no se tocan. */
export const RemaLoteBodySchema = z.object({
  pedidos: listaPedidos,
  nota: z.string().trim().max(300).nullable().optional(),
});
export type RemaLoteBody = z.infer<typeof RemaLoteBodySchema>;

/** Respuesta: lo que se guardó + el recálculo (como MaestrosEscrituraResponse). */
export const RemaLoteResponseSchema = z.object({
  mensaje: z.string(),
  agregados: z.array(z.string()),
  yaEstaban: z.array(z.string()),
  recalculo: RecalculoSchema,
});
export type RemaLoteResponse = z.infer<typeof RemaLoteResponseSchema>;

/* ---------------- Asignar a grupo en lote ---------------- */

/**
 * POST /api/admin/maestros/asignaciones/lote — `simular: true` NO escribe (la pantalla muestra qué pasaría).
 * Pedido que no existe en `grupo_pedidos` → `noExisten` (se rechaza). Ya en este grupo → `yaEnGrupo` (no se toca).
 * En otro grupo → `enOtroGrupo`: se mueve solo con `reasignar: true`.
 */
export const AsignarLoteBodySchema = z.object({
  grupoId: z.uuid({ error: "Elegí un grupo." }),
  pedidos: listaPedidos,
  simular: z.boolean().default(false),
  reasignar: z.boolean().default(false),
});
export type AsignarLoteBody = z.infer<typeof AsignarLoteBodySchema>;

export const AsignarLoteResultadoSchema = z.object({
  nuevos: z.array(z.string()),
  yaEnGrupo: z.array(z.string()),
  enOtroGrupo: z.array(z.object({ pedido: z.string(), grupo: z.string() })),
  noExisten: z.array(z.string()),
  /** Cuántos se escribieron (0 si simular). = nuevos + (reasignar ? enOtroGrupo : 0). */
  guardados: z.number().int().min(0),
});
export type AsignarLoteResultado = z.infer<typeof AsignarLoteResultadoSchema>;

/** simular → solo `resultado`; si escribió → además `mensaje` y `recalculo`. */
export const AsignarLoteResponseSchema = z.object({
  resultado: AsignarLoteResultadoSchema,
  mensaje: z.string().optional(),
  recalculo: RecalculoSchema.optional(),
});
export type AsignarLoteResponse = z.infer<typeof AsignarLoteResponseSchema>;

/** DELETE /api/admin/maestros/asignaciones/lote — quitar varios (`pedidos`) o todos los de un grupo (`grupoId` + `todos`). */
export const QuitarAsignacionesLoteBodySchema = z.union([
  z.object({ pedidos: listaPedidos }),
  z.object({ grupoId: z.uuid(), todos: z.literal(true) }),
]);
export type QuitarAsignacionesLoteBody = z.infer<typeof QuitarAsignacionesLoteBodySchema>;

export const QuitarAsignacionesLoteResponseSchema = z.object({
  mensaje: z.string(),
  quitados: z.number().int().min(0),
  recalculo: RecalculoSchema,
});

export const MAESTROS_LOTE_API = {
  rema: "/api/admin/maestros/rema/lote",
  asignaciones: "/api/admin/maestros/asignaciones/lote",
};
