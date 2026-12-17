import type { KpiStatus } from "@/components/kpis/KpiCard";
import { fmtEntero, fmtPorcentaje } from "@/lib/format";
import type { Sumas } from "@/schemas/noecom/noecom";

/** Clase obligatoria para todo número de KPI / tabla. */
export const NUM = "font-mono tabular-nums tracking-tight";

/** Umbrales de eficiencia / fillrate (en %). */
export const UMBRAL_OPTIMO = 95;
export const UMBRAL_ATENCION = 70;

/** ≥ 95 % óptimo, ≥ 70 % atención, menor crítico. Sin unidades → neutro. */
export function estadoEficiencia(pct: number, hayUnidades = true): KpiStatus {
  if (!hayUnidades) return "neutral";
  if (pct >= UMBRAL_OPTIMO) return "optimal";
  if (pct >= UMBRAL_ATENCION) return "warning";
  return "critical";
}

/** Clase de color de texto para un % de eficiencia. */
export function claseEficiencia(pct: number, hayUnidades = true): string {
  switch (estadoEficiencia(pct, hayUnidades)) {
    case "optimal":
      return "text-emerald-600 dark:text-emerald-400";
    case "warning":
      return "text-amber-600 dark:text-amber-400";
    case "critical":
      return "text-rose-600 dark:text-rose-400";
    default:
      return "text-muted-foreground";
  }
}

/** % (0–100) → "45,3 %". */
export const pct = (valor: number): string => fmtPorcentaje.format(valor / 100);

export const entero = (valor: number): string => fmtEntero.format(valor);

/** Suma uni/pick/sep de cualquier lista. */
export function sumar(filas: readonly Sumas[]): Sumas {
  let uni = 0;
  let pick = 0;
  let sep = 0;
  for (const f of filas) {
    uni += f.uni;
    pick += f.pick;
    sep += f.sep;
  }
  return { uni, pick, sep };
}

/** Valores únicos ordenados alfabéticamente (es-AR). */
export function valoresUnicos(valores: Iterable<string>): string[] {
  return [...new Set(valores)].sort((a, b) => a.localeCompare(b, "es-AR"));
}

/** 'YYYY-MM-DD' → 'dd/mm/aaaa' sin pasar por Date (evita el corrimiento UTC → AR). null → "SIN FECHA". */
export function fechaCorta(iso: string | null): string {
  if (!iso) return "SIN FECHA";
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

/** Fechas ISO únicas no nulas de un conjunto de filas. */
export function fechasDe(filas: readonly { fecha: string | null }[]): string[] {
  const s = new Set<string>();
  for (const f of filas) if (f.fecha) s.add(f.fecha);
  return [...s];
}

/** Normaliza un texto de búsqueda (minúsculas, sin espacios extremos). */
export const normalizarBusqueda = (q: string): string => q.trim().toLowerCase();

/** Etiqueta de un grupo de clientes (null = "Clientes", sin determinar). */
export const etiquetaGrupoCliente = (g: string | null): string => g ?? "Clientes";

/** Sentinela para representar `grupoCliente = null` en selects y multi-selects. */
export const GRUPO_CLIENTE_NULO = "\u0000sin-grupo";

export const claveGrupoCliente = (g: string | null): string => g ?? GRUPO_CLIENTE_NULO;

/* ---------------- Antigüedad (Pendientes No Ecom / Ecom) ---------------- */

/** Color de una antigüedad en días: 0–1 normal, 2–3 atención (#F59E0B), ≥ 4 crítico (#F43F5E). null → atenuado. */
export function claseDias(dias: number | null): string {
  if (dias === null) return "text-muted-foreground";
  if (dias >= 4) return "font-semibold text-rose-600 dark:text-rose-400";
  if (dias >= 2) return "font-semibold text-amber-600 dark:text-amber-400";
  return "text-foreground";
}

/** Estado KPI de una antigüedad (mismos cortes que `claseDias`). */
export function estadoDias(dias: number | null): KpiStatus {
  if (dias === null) return "neutral";
  if (dias >= 4) return "critical";
  if (dias >= 2) return "warning";
  return "optimal";
}

/** Opciones del filtro de antigüedad ("" = todos; el resto = mínimo de días). */
export const OPCIONES_ANTIGUEDAD: readonly { valor: string; etiqueta: string }[] = [
  { valor: "1", etiqueta: "≥ 1 día" },
  { valor: "3", etiqueta: "≥ 3 días" },
  { valor: "7", etiqueta: "≥ 7 días" },
];

/** ¿`dias` cumple el filtro de antigüedad? ("" = todos; sin fecha solo pasa con "todos"). */
export function cumpleAntiguedad(dias: number | null, filtro: string): boolean {
  if (filtro === "") return true;
  return dias !== null && dias >= Number(filtro);
}
