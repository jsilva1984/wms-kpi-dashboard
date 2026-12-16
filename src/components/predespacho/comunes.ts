import { fmtEntero, fmtFechaHora } from "@/lib/format";
import type { ContenedorValidado, EstadoPlan, Plan } from "@/schemas/predespacho/predespacho";

export const NUM = "font-mono tabular-nums tracking-tight";

export const entero = (n: number): string => fmtEntero.format(n);

/** "15/12/2026 10:30" (hora AR). */
export const fechaHora = (iso: string): string => fmtFechaHora.format(new Date(iso)).replace(",", "");

/** Pill base (los colores van aparte, como clases literales para Tailwind v4). */
export const PILL =
  "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap";

/** Botón verde de acción confirmada (Predespachar). */
export const BOTON_EXITO =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-emerald-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

/* ---------------- Validación de contenedores ---------------- */

const TONO = {
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  violet: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  blue: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  teal: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
} as const;

export const CHIP_TEAL = TONO.teal;
export const CHIP_BLUE = TONO.blue;

/** Texto y color de la pill de validación. `codigoDestino`: código del cliente del plan. */
export function pillValidacion(c: ContenedorValidado, codigoDestino: string): { texto: string; clase: string } {
  switch (c.validacion) {
    case "LISTO":
      return { texto: "Listo", clase: TONO.emerald };
    case "REASIGNAR":
      return { texto: `Se reasigna a ${codigoDestino}`, clase: TONO.violet };
    case "CON_REMITO":
      return { texto: c.remito ? `Ya tiene remito ${c.remito}` : "Ya tiene remito", clase: TONO.amber };
    case "NO_ENCONTRADO":
      return { texto: "No está en Pre despacho", clase: TONO.rose };
    case "EN_OTRO_PLAN":
      return { texto: c.otroPlan ? `En plan ${c.otroPlan}` : "En otro plan", clase: TONO.amber };
  }
}

/* ---------------- Estado del plan ---------------- */

export const ESTILO_ESTADO_PLAN: Record<EstadoPlan, { texto: string; clase: string; borde: string }> = {
  PENDIENTE: { texto: "Pendiente", clase: TONO.blue, borde: "border-l-blue-500" },
  EJECUTANDO: { texto: "Ejecutándose", clase: TONO.violet, borde: "border-l-violet-500" },
  EJECUTADO: { texto: "Ejecutado", clase: TONO.emerald, borde: "border-l-emerald-500" },
  PARCIAL: { texto: "Parcial", clase: TONO.amber, borde: "border-l-amber-500" },
  ERROR: { texto: "Error", clase: TONO.rose, borde: "border-l-rose-500" },
};

/** Contenedores del plan que se reasignan al destino. */
export const reasignados = (p: Plan): number => p.contenedores.filter((c) => c.validacion === "REASIGNAR").length;
