import { TONO } from "@/components/planificar/comunes";
import { hoyArgentina } from "@/lib/reglas/ecom";
import type { AsignarPickersBody, PisoRegistro, ReglaPickers } from "@/schemas/planificacion/pickers";

/** Ola tildada lista para mandar (cuerpo del POST + datos para mostrar en la confirmación). */
export type OlaElegidaPickers = AsignarPickersBody["olas"][number] & {
  /** Nombre en el WMS. */
  nombre: string;
  unidades: number;
  /** Pickers que calculó la regla (con tope). */
  pickersRegla: number;
};

/** Pisos que siempre se muestran como columna (aunque vengan vacíos). */
export const PISOS_BASE = [1, 2, 3, 4] as const;

/** Días del rango por defecto del historial (hoy incluido). */
export const DIAS_HISTORIAL_DEFECTO = 7;

/** Pill y borde de cada regla: CAL/PERF ámbar, Resto azul, Ecom violeta. */
export const ESTILO_REGLA: Record<ReglaPickers, { pill: string; borde: string; caja: string; texto: string }> = {
  cal_perf: {
    pill: TONO.amber,
    borde: "border-l-amber-500",
    caja: "border-amber-500/30 bg-amber-500/[0.06]",
    texto: "text-amber-700 dark:text-amber-300",
  },
  resto: {
    pill: TONO.blue,
    borde: "border-l-blue-500",
    caja: "border-blue-500/30 bg-blue-500/[0.06]",
    texto: "text-blue-700 dark:text-blue-300",
  },
  ecom: {
    pill: TONO.violet,
    borde: "border-l-violet-500",
    caja: "border-violet-500/30 bg-violet-500/[0.06]",
    texto: "text-violet-700 dark:text-violet-300",
  },
};

/** Pisos base + cualquier piso extra que aparezca, ordenados. */
export function columnasPisos(extras: Iterable<number>): number[] {
  const s = new Set<number>(PISOS_BASE);
  for (const p of extras) s.add(p);
  return [...s].sort((a, b) => a - b);
}

/* ---------------- Fechas 'YYYY-MM-DD' (calendario, en UTC) ---------------- */

const DIA_MS = 86_400_000;

export function sumarDias(fecha: string, n: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS) + 1;
}

/** Últimos `DIAS_HISTORIAL_DEFECTO` días en AR, hoy incluido. */
export function rangoPorDefecto(): { desde: string; hasta: string } {
  const hasta = hoyArgentina();
  return { desde: sumarDias(hasta, -(DIAS_HISTORIAL_DEFECTO - 1)), hasta };
}

const DIAS_SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

/** '2026-12-18' → "vie 18/12/2026". */
export function fechaDia(fecha: string): string {
  const [a, m, d] = fecha.split("-");
  const dia = DIAS_SEMANA[new Date(`${fecha}T12:00:00Z`).getUTCDay()] ?? "";
  return `${dia} ${d}/${m}/${a}`;
}

/* ---------------- Pickers por piso del registro ---------------- */

/** Pickers de un piso registrado: los del reparto del WMS si los hay; si no, los de la regla. */
export const pickersDePiso = (p: PisoRegistro): number => p.pickersWms ?? p.pickersRegla;

export const AYUDA_PICKERS_PISO =
  "Pickers que el WMS puso en el piso al armar el reparto; si la asignación no tiene reparto, los que calcula la regla.";
