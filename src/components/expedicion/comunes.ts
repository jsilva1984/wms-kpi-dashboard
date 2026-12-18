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

export const LINK_TEAL =
  "rounded-sm text-xs font-semibold text-teal-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-60 dark:text-teal-300";

/** "etiqueta" / "etiquetas". */
export const etiquetasTexto = (n: number) => (n === 1 ? "etiqueta" : "etiquetas");
