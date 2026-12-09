/**
 * Reglas de negocio puras de Status de Preparación Ecom (spec §7.1).
 * Portadas 1:1 de `lib/ecomHelpers.ts` del Tablero Logístico.
 */

import type { CanalEcom } from "@/schemas/ingesta/ingesta";

/** Campos de `pedidos_ecom` que usan las reglas. */
export type FilaEcomRegla = {
  estado_pedido: string | null;
  cancelado: string | null;
  uni: number | string | null;
  uni_pick: number | string | null;
  uni_sep: number | string | null;
};

/** PostgREST puede devolver numeric como string: siempre `Number(v) || 0`. */
export const num = (v: number | string | null | undefined): number => Number(v) || 0;

const estadoDe = (f: { estado_pedido: string | null }): string =>
  (f.estado_pedido || "").trim().toUpperCase();

/* ---------------- Canal ---------------- */

/** "MELI" si ooll_asignado es MELI (trim, mayúsculas); cualquier otro valor → "INTRALOG". */
export function canalDeOoll(ooll: string | null): CanalEcom {
  const v = (ooll || "").trim().toUpperCase();
  return v === "MELI" ? "MELI" : "INTRALOG";
}

/* ---------------- Contables ---------------- */

/** Por Fecha / Por Pedidos: fuera canceladas, despachadas, cargadas al camión y devoluciones. */
export const ESTADOS_EXCLUIDOS_ECOM: readonly string[] = [
  "OD_CANCELADA",
  "OD_DESPACHADO",
  "OD_CARGA_CAMION",
  "OD_RECIBIDO_DEV",
];

export function esContableEcom(f: Pick<FilaEcomRegla, "estado_pedido" | "cancelado">): boolean {
  if ((f.cancelado || "").trim().toLowerCase() === "true") return false;
  return !ESTADOS_EXCLUIDOS_ECOM.includes(estadoDe(f));
}

/** Resumen: las canceladas SÍ entran (tienen tarjeta propia) y el flag `cancelado` no excluye. */
export const ESTADOS_EXCLUIDOS_ECOM_RESUMEN: readonly string[] = [
  "OD_DESPACHADO",
  "OD_CARGA_CAMION",
  "OD_RECIBIDO_DEV",
];

/** Con "Demanda Total = Sí" (`incluirTodos`) no se excluye nada. */
export function esContableEcomResumen(
  f: Pick<FilaEcomRegla, "estado_pedido">,
  incluirTodos = false,
): boolean {
  if (incluirTodos) return true;
  return !ESTADOS_EXCLUIDOS_ECOM_RESUMEN.includes(estadoDe(f));
}

/* ---------------- Cancelaciones ---------------- */

/** "Canceladas por Clientes": estado OD_CANCELADA (suma `uni` completo). */
export function esCanceladaPorClienteEcom(f: Pick<FilaEcomRegla, "estado_pedido">): boolean {
  return estadoDe(f) === "OD_CANCELADA";
}

/** "Canceladas sin stock": OD_CARGA_CAMION con `uni - uni_sep > 0`. */
export function esCanceladaSinStockEcom(
  f: Pick<FilaEcomRegla, "estado_pedido" | "uni" | "uni_sep">,
): boolean {
  if (estadoDe(f) !== "OD_CARGA_CAMION") return false;
  return num(f.uni) - num(f.uni_sep) > 0;
}

/** Unidades que aporta la fila a "Canceladas por Clientes". */
export function unidadesCanceladasPorCliente(f: Pick<FilaEcomRegla, "estado_pedido" | "uni">): number {
  return esCanceladaPorClienteEcom(f) ? num(f.uni) : 0;
}

/** Unidades que aporta la fila a "Canceladas sin stock" (`uni - uni_sep`). */
export function unidadesCanceladasSinStock(
  f: Pick<FilaEcomRegla, "estado_pedido" | "uni" | "uni_sep">,
): number {
  return esCanceladaSinStockEcom(f) ? num(f.uni) - num(f.uni_sep) : 0;
}

/* ---------------- Pick / Sep efectivos (Resumen) ---------------- */

// OD_CANCELADA aporta 0: sus unidades ya están completas en "Canceladas por Clientes".
export function pickEfectivoResumenEcom(f: Pick<FilaEcomRegla, "estado_pedido" | "uni_pick">): number {
  return esCanceladaPorClienteEcom(f) ? 0 : num(f.uni_pick);
}
export function sepEfectivoResumenEcom(f: Pick<FilaEcomRegla, "estado_pedido" | "uni_sep">): number {
  return esCanceladaPorClienteEcom(f) ? 0 : num(f.uni_sep);
}

/* ---------------- Pendientes y % ---------------- */

export type TotalesEcom = {
  totalUni: number;
  totalPick: number;
  totalSep: number;
  canceladasPorClientes: number;
  canceladasSinStock: number;
};

/** Pendientes del Resumen, nunca negativos. */
export function pendientesEcom(t: TotalesEcom): { pendPick: number; pendSep: number } {
  return {
    pendPick: Math.max(0, t.totalUni - t.canceladasPorClientes - t.totalPick),
    pendSep: Math.max(
      0,
      t.totalUni - t.canceladasPorClientes - t.canceladasSinStock - t.totalSep,
    ),
  };
}

/** % Cancelaciones = canceladas sin stock / uni × 100 (0 si uni = 0). */
export function porcentajeCancelaciones(canceladasSinStock: number, uni: number): number {
  return uni > 0 ? (canceladasSinStock / uni) * 100 : 0;
}

/** KPIs del Resumen Ecom sobre un conjunto de filas (aplica `esContableEcomResumen`). */
export function totalesResumenEcom(
  filas: readonly FilaEcomRegla[],
  incluirTodos = false,
): TotalesEcom & { pendPick: number; pendSep: number } {
  const t: TotalesEcom = {
    totalUni: 0,
    totalPick: 0,
    totalSep: 0,
    canceladasPorClientes: 0,
    canceladasSinStock: 0,
  };
  for (const f of filas) {
    if (!esContableEcomResumen(f, incluirTodos)) continue;
    t.totalUni += num(f.uni);
    t.totalPick += pickEfectivoResumenEcom(f);
    t.totalSep += sepEfectivoResumenEcom(f);
    t.canceladasPorClientes += unidadesCanceladasPorCliente(f);
    t.canceladasSinStock += unidadesCanceladasSinStock(f);
  }
  return { ...t, ...pendientesEcom(t) };
}

/* ---------------- Fechas ---------------- */

/** Hoy (YYYY-MM-DD) en hora de Argentina, como el WMS arma la fecha de creación. */
export function hoyArgentina(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(
    ahora,
  );
}
