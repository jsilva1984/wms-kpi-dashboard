import { pendientesEcom, porcentajeCancelaciones } from "@/lib/reglas/ecom";
import type { TotalesResumenEcom } from "@/schemas/ecom/ecom";

/**
 * Métricas derivadas del Resumen Ecom (spec §7.1) para el total, una marca o un canal.
 * Puro (cliente y servidor). Siempre sobre totales sumados (nunca promediar porcentajes).
 */

export type MetricasResumenEcom = {
  /** max(0, uni − canceladasCliente − pick). */
  pendPick: number;
  /** max(0, uni − canceladasCliente − canceladasSinStock − sep). */
  pendSep: number;
  /** pick / uni × 100 (0 si uni = 0). */
  eficPick: number;
  /** sep / uni × 100 (0 si uni = 0). */
  eficSep: number;
  /** canceladasSinStock / uni × 100 (0 si uni = 0). */
  porcentajeCancelaciones: number;
};

export function metricasResumenEcom(t: TotalesResumenEcom): MetricasResumenEcom {
  const { pendPick, pendSep } = pendientesEcom({
    totalUni: t.uni,
    totalPick: t.pick,
    totalSep: t.sep,
    canceladasPorClientes: t.canceladasCliente,
    canceladasSinStock: t.canceladasSinStock,
  });
  return {
    pendPick,
    pendSep,
    eficPick: t.uni > 0 ? (t.pick / t.uni) * 100 : 0,
    eficSep: t.uni > 0 ? (t.sep / t.uni) * 100 : 0,
    porcentajeCancelaciones: porcentajeCancelaciones(t.canceladasSinStock, t.uni),
  };
}
