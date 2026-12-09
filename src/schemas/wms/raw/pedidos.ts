import { z } from "zod";

/**
 * Esquema de ENTRADA (crudo) de las grillas de pedidos del WMS:
 * pedido/find_resumen_grupo_by, pedido/find_resumen_tienda_by,
 * pedido/find_resumen_grupo_tienda_by y pedido/find_by.
 *
 * Página Spring: `content` (filas) + `totalElements` (total del filtro).
 * Las filas quedan como registros genéricos: los mappers de
 * src/lib/ingesta/mappers.ts las convierten y validan contra el contrato.
 */
export const WmsFilaCrudaSchema = z.record(z.string(), z.unknown());
export type WmsFilaCruda = z.infer<typeof WmsFilaCrudaSchema>;

export const WmsPaginaSchema = z.object({
  content: z.array(WmsFilaCrudaSchema),
  totalElements: z.coerce.number().int().nonnegative(),
});
export type WmsPagina = z.infer<typeof WmsPaginaSchema>;
