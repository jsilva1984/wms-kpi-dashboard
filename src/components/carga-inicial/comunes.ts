/**
 * Helpers puros de Status Carga Inicial (sin React): sumas, completitud, orden de curvas,
 * opciones de filtros y formatos. Las métricas derivadas salen SIEMPRE de las sumas.
 */

import { fmtEntero, LOCALE } from "@/lib/format";
import { ORDEN_CURVAS } from "@/schemas/carga-inicial/carga-inicial";
import type { OpcionFiltro } from "@/components/noecom/controles";

export const NUM = "font-mono tabular-nums tracking-tight";

/** Clase de "A Repartir": naranja/ámbar y negrita. */
export const A_REPARTIR_CLASS = "font-bold text-amber-600 dark:text-amber-400";

export type MetricasCI = {
  pedidas: number;
  distribuidas: number;
  aRepartir: number;
  stock: number;
};

export const METRICAS_CERO: Readonly<MetricasCI> = {
  pedidas: 0,
  distribuidas: 0,
  aRepartir: 0,
  stock: 0,
};

export function nuevasMetricas(): MetricasCI {
  return { ...METRICAS_CERO };
}

/** Acumula `b` en `a` (muta `a`). */
export function acumular(a: MetricasCI, b: MetricasCI): void {
  a.pedidas += b.pedidas;
  a.distribuidas += b.distribuidas;
  a.aRepartir += b.aRepartir;
  a.stock += b.stock;
}

export function sumar(filas: readonly MetricasCI[]): MetricasCI {
  const t = nuevasMetricas();
  for (const f of filas) acumular(t, f);
  return t;
}

export function pendientes(m: MetricasCI): number {
  return m.pedidas - m.distribuidas;
}

/** distribuidas / pedidas · 100 (0 si no hay pedidas). */
export function completitud(m: MetricasCI): number {
  return m.pedidas > 0 ? (m.distribuidas / m.pedidas) * 100 : 0;
}

export type TonoCompletitud = "emerald" | "amber" | "rose";

/** Semáforo: ≥ 95 verde, ≥ 70 ámbar, menor rojo. */
export function tonoCompletitud(pct: number): TonoCompletitud {
  if (pct >= 95) return "emerald";
  if (pct >= 70) return "amber";
  return "rose";
}

export const entero = (n: number): string => fmtEntero.format(n);

const fmtPct = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
export const porcentaje = (pct: number): string => `${fmtPct.format(pct)}%`;

/** Número con hasta 2 decimales (es-AR), para lectura del plan. */
export const fmtNumeroPlan = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' (sin pasar por Date: no hay corrimientos de zona). */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

export const comparar = (a: string, b: string): number => a.localeCompare(b, LOCALE);

/** Orden de curvas: ORDEN_CURVAS primero (en ese orden), las desconocidas al final alfabéticas. */
export function compararCurvas(a: string, b: string): number {
  const orden: readonly string[] = ORDEN_CURVAS;
  const ia = orden.indexOf(a);
  const ib = orden.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return comparar(a, b);
}

export function opcionesDe(
  valores: Iterable<string>,
  orden: (a: string, b: string) => number = comparar
): OpcionFiltro[] {
  return [...new Set(valores)].sort(orden).map((v) => ({ valor: v, etiqueta: v }));
}

/* ---------------- Agregados ---------------- */

export type FilaBase = MetricasCI & { marca: string; curva: string; grupo: string };

export type MarcaCurva = MetricasCI & { marca: string; curva: string; clave: string };

export const claveMarcaCurva = (marca: string, curva: string): string => `${marca}\u0000${curva}`;

/**
 * Consolida por (marca, curva). Orden: marcas por pedidas desc (desempate alfabético);
 * dentro de cada marca, curvas según `compararCurvas`.
 */
export function consolidarMarcaCurva(filas: readonly FilaBase[]): MarcaCurva[] {
  const mapa = new Map<string, MarcaCurva>();
  const porMarca = new Map<string, number>();
  for (const f of filas) {
    const clave = claveMarcaCurva(f.marca, f.curva);
    let mc = mapa.get(clave);
    if (!mc) {
      mc = { marca: f.marca, curva: f.curva, clave, ...nuevasMetricas() };
      mapa.set(clave, mc);
    }
    acumular(mc, f);
    porMarca.set(f.marca, (porMarca.get(f.marca) ?? 0) + f.pedidas);
  }
  return [...mapa.values()].sort(
    (a, b) =>
      (a.marca === b.marca
        ? 0
        : (porMarca.get(b.marca) ?? 0) - (porMarca.get(a.marca) ?? 0) || comparar(a.marca, b.marca)) ||
      compararCurvas(a.curva, b.curva)
  );
}

export type PorGrupo = MetricasCI & { grupo: string };

/** Desglose por grupo de las filas de una (marca, curva), orden pedidas desc. */
export function desglosePorGrupo(
  filas: readonly FilaBase[],
  marca: string,
  curva: string
): PorGrupo[] {
  const mapa = new Map<string, PorGrupo>();
  for (const f of filas) {
    if (f.marca !== marca || f.curva !== curva) continue;
    let g = mapa.get(f.grupo);
    if (!g) {
      g = { grupo: f.grupo, ...nuevasMetricas() };
      mapa.set(f.grupo, g);
    }
    acumular(g, f);
  }
  return [...mapa.values()].sort((a, b) => b.pedidas - a.pedidas || comparar(a.grupo, b.grupo));
}

/** Consolidado marca · curva · grupo (para la hoja "Por grupo" del Excel). */
export function consolidarMarcaCurvaGrupo(
  filas: readonly FilaBase[]
): (MetricasCI & { marca: string; curva: string; grupo: string })[] {
  const salida: (MetricasCI & { marca: string; curva: string; grupo: string })[] = [];
  for (const mc of consolidarMarcaCurva(filas)) {
    for (const g of desglosePorGrupo(filas, mc.marca, mc.curva)) {
      salida.push({ marca: mc.marca, curva: mc.curva, ...g });
    }
  }
  return salida;
}

/** Porcentaje redondeado a 1 decimal para Excel (número, no texto). */
export function pctExcel(m: MetricasCI): number {
  return Math.round(completitud(m) * 10) / 10;
}
