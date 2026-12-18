import { fmtEntero, fmtFechaHora } from "@/lib/format";
import {
  esCorregible,
  type ContenedorValidado,
  type EstadoPlan,
  type OrigenPredespacho,
  type Plan,
} from "@/schemas/predespacho/predespacho";

export const NUM = "font-mono tabular-nums tracking-tight";

export const entero = (n: number): string => fmtEntero.format(n);

/** "15/12/2026 10:30" (hora AR). */
export const fechaHora = (iso: string): string => fmtFechaHora.format(new Date(iso)).replace(",", "");

/** Igual que fmtFechaHora pero forzado a 24 h: es-AR usa 12 h ("02:58 p. m.") y sin el "p. m." la hora queda mal. */
const fmtDiaHora24 = new Intl.DateTimeFormat(fmtFechaHora.resolvedOptions().locale, {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: fmtFechaHora.resolvedOptions().timeZone,
});

/** "16/12 14:58" (ahora, hora AR, 24 h): para nombres de plan por defecto. */
export function diaHoraCorta(fecha: Date = new Date()): string {
  const p: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const x of fmtDiaHora24.formatToParts(fecha)) p[x.type] = x.value;
  return `${p.day ?? ""}/${p.month ?? ""} ${p.hour ?? ""}:${p.minute ?? ""}`;
}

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
export const CHIP_VIOLET = TONO.violet;

/** Pill del origen del plan (tarjetas de pendientes). */
export const ESTILO_ORIGEN: Record<OrigenPredespacho, { texto: string; clase: string }> = {
  remanentes: { texto: "REMANENTES", clase: TONO.teal },
  despacho: { texto: "DESPACHO", clase: TONO.violet },
};

/**
 * Texto y color de la pill de validación. `codigoDestino`: código del cliente del plan
 * (solo remanentes; en despacho nunca hay REASIGNAR).
 */
export function pillValidacion(c: ContenedorValidado, codigoDestino: string): { texto: string; clase: string } {
  switch (c.validacion) {
    case "LISTO":
      return { texto: "Listo", clase: TONO.emerald };
    case "REASIGNAR":
      return { texto: `Se reasigna a ${codigoDestino}`, clase: TONO.violet };
    case "CON_REMITO":
      return { texto: c.remito ? `Ya tiene remito ${c.remito}` : "Ya tiene remito", clase: TONO.amber };
    case "NO_ENCONTRADO": {
      const k = esCorregible(c) ? c.correccion : null;
      if (k === null) return { texto: "No está en Pre despacho", clase: TONO.rose };
      const partes = [k.estadoNuevo !== null && "estado", k.asignarLocal && "local", k.tipoNuevo !== null && "tipo"].filter(
        (x): x is string => typeof x === "string",
      );
      if (partes.length === 1) {
        const solo = { estado: "Estado no válido", local: "Sin local", tipo: "Tipo no válido" }[partes[0] as "estado" | "local" | "tipo"];
        return { texto: solo, clase: TONO.amber };
      }
      const texto = `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
      return { texto: texto.charAt(0).toUpperCase() + texto.slice(1), clase: TONO.amber };
    }
    case "EN_OTRO_PLAN":
      return { texto: c.otroPlan ? `En plan ${c.otroPlan}` : "En otro plan", clase: TONO.amber };
    case "SIN_CLIENTE":
      return { texto: "Sin local", clase: TONO.rose };
  }
}

/**
 * Motivo concreto debajo de la pill (NO_ENCONTRADO con estado leído en Contenedores del WMS):
 * corregible → "Estado en el WMS: PA_CARGA_INICIAL_A"; no corregible → "Estado PA_DESPACHADO". null si no aplica.
 */
export function motivoValidacion(c: ContenedorValidado): { prefijo: string; estado: string } | null {
  if (c.validacion !== "NO_ENCONTRADO" || c.estadoWms === null) return null;
  const tipo = c.correccion?.tipoNuevo ? ` · tipo ${c.correccion.tipoActual ?? "?"} → ${c.correccion.tipoNuevo}` : "";
  return { prefijo: esCorregible(c) ? "Estado en el WMS:" : "Estado", estado: `${c.estadoWms}${tipo}` };
}

/* ---------------- Locales (despacho) ---------------- */

/** Código del local de un "1198 - VILLA DEVOTO - CHEEK S.A." (o el texto entero si no tiene guion). */
export function codigoLocal(clienteActual: string): string {
  const i = clienteActual.indexOf(" - ");
  return (i > 0 ? clienteActual.slice(0, i) : clienteActual).trim();
}

/** Códigos de local distintos de una lista de contenedores validados (sin los que no tienen local). */
export function localesDistintos(contenedores: readonly ContenedorValidado[]): string[] {
  const s = new Set<string>();
  for (const c of contenedores) if (c.clienteActual) s.add(codigoLocal(c.clienteActual));
  return [...s];
}

/**
 * Local / cliente para mostrar en una tarjeta: el del plan si lo tiene (remanentes o despacho de un
 * solo local); si no, "Varios locales (N)".
 */
export function localDelPlan(p: Plan): { codigo: string; nombre: string } {
  if (p.clienteNombre !== null) {
    return { codigo: p.clienteCodigo ?? "—", nombre: p.clienteNombre };
  }
  const n = localesDistintos(p.contenedores).length;
  if (n === 1) {
    const actual = p.contenedores.find((c) => c.clienteActual)?.clienteActual ?? "";
    return { codigo: codigoLocal(actual), nombre: actual };
  }
  return { codigo: `${fmtEntero.format(n)} locales`, nombre: "Varios locales" };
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
