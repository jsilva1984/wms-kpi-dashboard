import { z } from "zod";

/**
 * CONTRATO — Planeamiento F2.1 · Pedidos en revisión (doc §12.3). Pedidos No Ecom frenados (p. ej. faltante de
 * stock): no aparecen en el árbol de Planificar pedidos, no se pueden cerrar en un plan y salen de
 * "Pendientes de planificar". Se agregan desde el árbol y se quitan desde la lista "En revisión".
 * Permiso: `noecom.planificar` (en alguna marca) para agregar / quitar; ver la lista también con
 * `noecom.planificar_ejecutar` o `noecom.pendientes`.
 * Tabla `planificar_grt_revision(pedido pk, motivo, creado_por, creado_por_email, creado_en)`, escritura solo por RPC.
 */

/** Mismo formato que el Panel: número de pedido del WMS. */
export const PEDIDO_REVISION_REGEX = /^[A-Za-z0-9._-]{1,40}$/;
export const MAX_PEDIDOS_REVISION_POR_VEZ = 200;
export const MAX_LARGO_MOTIVO_REVISION = 200;
export const MOTIVO_REVISION_DEFECTO = "Faltante de stock";

const pedido = z.string().trim().regex(PEDIDO_REVISION_REGEX, "Pedido inválido.");

export const PedidoEnRevisionSchema = z.object({
  pedido: z.string(),
  motivo: z.string().nullable(),
  creadoPor: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
});
export type PedidoEnRevision = z.infer<typeof PedidoEnRevisionSchema>;

/** GET /api/planificar/revision — todos los pedidos en revisión, más nuevos primero. */
export const RevisionResponseSchema = z.object({
  pedidos: z.array(PedidoEnRevisionSchema),
  /** `noecom.planificar` en alguna marca: puede agregar y quitar. */
  puedeEditar: z.boolean(),
});
export type RevisionResponse = z.infer<typeof RevisionResponseSchema>;

/** POST /api/planificar/revision — agrega (upsert por pedido: si ya estaba, actualiza el motivo). */
export const AgregarRevisionBodySchema = z.object({
  pedidos: z
    .array(pedido)
    .min(1, "Elegí al menos un pedido.")
    .max(MAX_PEDIDOS_REVISION_POR_VEZ, `Hasta ${MAX_PEDIDOS_REVISION_POR_VEZ} pedidos por vez.`)
    .transform((ps) => [...new Set(ps)]),
  motivo: z.string().trim().max(MAX_LARGO_MOTIVO_REVISION).nullable().optional(),
});
export type AgregarRevisionBody = z.infer<typeof AgregarRevisionBodySchema>;

/** DELETE /api/planificar/revision — saca pedidos de revisión (vuelven al árbol y a Pendientes). */
export const QuitarRevisionBodySchema = z.object({
  pedidos: z.array(pedido).min(1).max(MAX_PEDIDOS_REVISION_POR_VEZ),
});
export type QuitarRevisionBody = z.infer<typeof QuitarRevisionBodySchema>;

/** POST y DELETE devuelven la lista actualizada y cuántos cambiaron. */
export const EscrituraRevisionResponseSchema = RevisionResponseSchema.extend({
  cambiados: z.number().int().min(0),
});
export type EscrituraRevisionResponse = z.infer<typeof EscrituraRevisionResponseSchema>;

export const REVISION_API = "/api/planificar/revision";
export const revisionKeys = { todo: ["planificar", "revision"] as const };
