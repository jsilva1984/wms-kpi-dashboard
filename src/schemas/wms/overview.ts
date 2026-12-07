import { z } from "zod";

/**
 * CONTRATO: /api/wms-proxy/overview  (Resumen Ejecutivo)
 * Fuente de verdad compartida entre el proxy WMS (server) y la UI (client).
 * Cualquier cambio aquí debe reflejarse en el borrador SQL `kpi_overview_snapshots`.
 */

export const KpiStatusSchema = z.enum(["optimal", "warning", "critical", "neutral"]);
export type KpiStatus = z.infer<typeof KpiStatusSchema>;

export const OverviewKpiIdSchema = z.enum([
  "orders_shipped", // Pedidos despachados hoy (unidades: pedidos)
  "picking_productivity", // Productividad de picking (líneas/hora)
  "inventory_accuracy", // Exactitud de inventario (%)
  "dock_to_stock", // Tiempo muelle-a-stock (horas)
]);
export type OverviewKpiId = z.infer<typeof OverviewKpiIdSchema>;

export const OverviewKpiSchema = z.object({
  id: OverviewKpiIdSchema,
  label: z.string().min(1),
  value: z.number().finite(),
  unit: z.string(),
  /** Variación porcentual vs ayer, ya redondeada a 1 decimal. Ej: 4.2, -1.3 */
  deltaPct: z.number().finite(),
  /** Cumplimiento de meta 0–100 (entero). */
  targetProgress: z.number().int().min(0).max(100),
  status: KpiStatusSchema,
});
export type OverviewKpi = z.infer<typeof OverviewKpiSchema>;

export const HourlyThroughputPointSchema = z.object({
  /** Hora local en formato "HH:00" (ej. "08:00"). */
  hour: z.string().regex(/^\d{2}:00$/),
  picked: z.number().int().nonnegative(),
  shipped: z.number().int().nonnegative(),
});
export type HourlyThroughputPoint = z.infer<typeof HourlyThroughputPointSchema>;

export const OverviewResponseSchema = z.object({
  warehouseId: z.string().min(1),
  generatedAt: z.iso.datetime(),
  /** Siempre exactamente 4 KPIs, en el orden de OverviewKpiIdSchema. */
  kpis: z.array(OverviewKpiSchema).length(4),
  hourlyThroughput: z.array(HourlyThroughputPointSchema).min(1),
});
export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;

export const OVERVIEW_ENDPOINT = "/api/wms-proxy/overview" as const;
export const overviewQueryKey = ["wms", "overview"] as const;
