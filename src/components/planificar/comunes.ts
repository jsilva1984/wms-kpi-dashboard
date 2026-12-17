import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { ETIQUETA_TIPO_GRT, type EstadoCorrida, type EstadoPlanGrt, type PlanGrt } from "@/schemas/planificacion/grt";

export const NUM = "font-mono tabular-nums tracking-tight";

export const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

export const entero = (n: number): string => fmtEntero.format(n);

/** "15/12/2026 10:30" (hora AR). */
export const fechaHora = (iso: string): string => fmtFechaHora.format(new Date(iso)).replace(",", "");

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

/** "hace 5 min", "hace 2 h 10 min", "hace 3 días". */
export function haceTexto(iso: string, ahora: number): string {
  const ms = Math.max(0, ahora - new Date(iso).getTime());
  if (ms < MIN) return "hace menos de 1 min";
  if (ms < HORA) return `hace ${Math.floor(ms / MIN)} min`;
  if (ms < DIA) {
    const h = Math.floor(ms / HORA);
    const m = Math.floor((ms % HORA) / MIN);
    return m > 0 ? `hace ${h} h ${m} min` : `hace ${h} h`;
  }
  const d = Math.floor(ms / DIA);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

/** Tono de la última lectura: fresca (< 30 min), vieja (< 4 h), muy vieja. */
export function tonoLectura(iso: string, ahora: number): "emerald" | "amber" | "rose" {
  const ms = ahora - new Date(iso).getTime();
  if (ms < 30 * MIN) return "emerald";
  if (ms < 4 * HORA) return "amber";
  return "rose";
}

/** Pill base (colores aparte, como clases literales para Tailwind v4). */
export const PILL =
  "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap";

export const TONO = {
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  violet: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  blue: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  teal: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
} as const;

/** Antigüedad de una línea: ≤ 2 días óptimo, 3-5 atención, > 5 crítico. */
export function claseDias(dias: number | null): string {
  if (dias === null) return "text-muted-foreground";
  if (dias <= 2) return "text-emerald-600 dark:text-emerald-400";
  if (dias <= 5) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

export function pillDias(dias: number | null): string {
  if (dias === null) return "border-border bg-muted/40 text-muted-foreground";
  if (dias <= 2) return TONO.emerald;
  if (dias <= 5) return TONO.amber;
  return TONO.rose;
}

export const ESTILO_ESTADO_PLAN: Record<EstadoPlanGrt, { texto: string; clase: string; borde: string }> = {
  cerrado: { texto: "Cerrado", clase: TONO.blue, borde: "border-l-blue-500" },
  pendiente: { texto: "En corrida", clase: TONO.violet, borde: "border-l-violet-500" },
  ok: { texto: "OK", clase: TONO.emerald, borde: "border-l-emerald-500" },
  sin_stock: { texto: "Planificado · sin stock", clase: TONO.amber, borde: "border-l-amber-500" },
  error: { texto: "Error", clase: TONO.rose, borde: "border-l-rose-500" },
  omitida: { texto: "Omitida", clase: TONO.amber, borde: "border-l-amber-500" },
};

export const ESTILO_ESTADO_CORRIDA: Record<EstadoCorrida, { texto: string; clase: string }> = {
  en_curso: { texto: "En curso", clase: TONO.violet },
  completa: { texto: "Completa", clase: TONO.emerald },
  cortada: { texto: "Cortada", clase: TONO.rose },
  cancelada: { texto: "Cancelada", clase: TONO.amber },
  error: { texto: "Error", clase: TONO.rose },
};

/** "Reposición" o "B2B · PES · Retira". */
export function textoTipoPlan(p: Pick<PlanGrt, "tipo" | "esPes" | "retira">): string {
  if (p.tipo !== "B2B") return ETIQUETA_TIPO_GRT[p.tipo];
  const partes: string[] = [ETIQUETA_TIPO_GRT.B2B];
  if (p.esPes !== null) partes.push(p.esPes ? "PES" : "No PES");
  if (p.retira !== null) partes.push(p.retira ? "Retira" : "Transporte");
  return partes.join(" · ");
}

/**
 * Olas del WMS que genera un plan. `cantidadSubolas` ya es la cantidad real de olas (CAL/PERF, RESTO o TODOS, partidas
 * cada MAX_UNIDADES_POR_OLA), así que no depende de `unaSolaOla`; se mantiene en la firma por compatibilidad.
 */
export const olasDePlan = (p: Pick<PlanGrt, "unaSolaOla" | "cantidadSubolas">): number => p.cantidadSubolas;
