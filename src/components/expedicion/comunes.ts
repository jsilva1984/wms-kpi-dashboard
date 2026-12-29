import { fmtFecha, fmtFechaHora, fmtHora } from "@/lib/format";

/**
 * Clases compartidas de Expedición (tema teal). Literales completos para que Tailwind v4 las detecte.
 */

export const NUM = "font-mono tabular-nums tracking-tight";

export const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

export const TARJETA = "flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs";

export const BOTON_TEAL =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white shadow-sm shadow-teal-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

export const BOTON_TEAL_SUAVE =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 text-xs font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-50 dark:text-teal-300";

export const BOTON_ROSE_SUAVE =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300";

export const LINK_TEAL =
  "rounded-sm text-xs font-semibold text-teal-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-60 dark:text-teal-300";

/** "etiqueta" / "etiquetas". */
export const etiquetasTexto = (n: number) => (n === 1 ? "etiqueta" : "etiquetas");

/** "2026-01-05" → "05/01/2026". */
export const fechaCorta = (dia: string) => dia.split("-").reverse().join("/");

/** "HH:MM" si es de hoy; con fecha si es de otro día. */
export function textoActualizado(iso: string, ahoraMs: number): string {
  const fecha = new Date(iso);
  return fmtFecha.format(fecha) === fmtFecha.format(new Date(ahoraMs)) ? fmtHora.format(fecha) : fmtFechaHora.format(fecha);
}
