import { LOCALE, TIMEZONE, fmtEntero, fmtFechaHora } from "@/lib/format";
import {
  ESTADOS_SEGUIMIENTO,
  ETIQUETA_ESTADO,
  type ContenedorSeguimiento,
  type EstadoSeguimiento,
  type Importacion,
  type LocalSeguimiento,
} from "@/schemas/seguimiento/seguimiento";

export const NUM = "font-mono tabular-nums tracking-tight";

export const entero = (n: number): string => fmtEntero.format(n);

/* ---------------- Colores por estado (clases literales para Tailwind v4) ---------------- */

export const ESTILO_ESTADO: Record<
  EstadoSeguimiento,
  { barra: string; pill: string; texto: string; corto: string }
> = {
  DESP: {
    barra: "bg-emerald-500",
    pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    texto: "text-emerald-600 dark:text-emerald-400",
    corto: "desp.",
  },
  ENV: {
    barra: "bg-violet-500",
    pill: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    texto: "text-violet-600 dark:text-violet-400",
    corto: "en desp.",
  },
  OK: {
    barra: "bg-blue-500",
    pill: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    texto: "text-blue-600 dark:text-blue-400",
    corto: "predesp.",
  },
  SIN: {
    barra: "bg-rose-500",
    pill: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    texto: "text-rose-600 dark:text-rose-400",
    corto: "sin",
  },
};

/* ---------------- Conteos ---------------- */

export type Conteo = Record<EstadoSeguimiento, number> & { contenedores: number; unidades: number };

export function contar(contenedores: readonly ContenedorSeguimiento[]): Conteo {
  const c: Conteo = { DESP: 0, ENV: 0, OK: 0, SIN: 0, contenedores: 0, unidades: 0 };
  for (const x of contenedores) {
    c[x.estado]++;
    c.contenedores++;
    c.unidades += x.unidades;
  }
  return c;
}

export const ESTADOS = ESTADOS_SEGUIMIENTO;
export { ETIQUETA_ESTADO };

/* ---------------- Filtros ---------------- */

/** Sentinela de "Sin grupo" en el select. */
export const SIN_GRUPO = "\u0000sin-grupo";

export type Filtros = { q: string; grupo: string; estado: "" | EstadoSeguimiento };

export type LocalFiltrado = { local: LocalSeguimiento; contenedores: ContenedorSeguimiento[]; conteo: Conteo };

const norm = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Aplica búsqueda (local o contenedor), grupo y estado. Si la búsqueda coincide con el local
 * (destino, ENVIAR A, código o nombre del cliente) entran todos sus contenedores; si no, solo los
 * contenedores cuyo número coincide. Orden: contenedores desc, luego nombre.
 */
export function filtrarLocales(locales: readonly LocalSeguimiento[], f: Filtros): LocalFiltrado[] {
  const q = norm(f.q);
  const salida: LocalFiltrado[] = [];
  for (const local of locales) {
    if (f.grupo !== "") {
      const ok = f.grupo === SIN_GRUPO ? local.grupos.length === 0 : local.grupos.includes(f.grupo);
      if (!ok) continue;
    }
    const coincideLocal =
      q === "" ||
      norm(local.destino).includes(q) ||
      norm(local.enviarA).includes(q) ||
      (local.clienteCodigo !== null && local.clienteCodigo.includes(q)) ||
      (local.clienteNombre !== null && norm(local.clienteNombre).includes(q));
    const contenedores = local.contenedores
      .filter(
        (c) =>
          (f.estado === "" || c.estado === f.estado) &&
          (coincideLocal || norm(c.contenedor).includes(q))
      )
      .sort((a, b) => ORDEN_DETALLE[a.estado] - ORDEN_DETALLE[b.estado] || a.contenedor.localeCompare(b.contenedor, LOCALE));
    if (contenedores.length === 0) continue;
    salida.push({ local, contenedores, conteo: contar(contenedores) });
  }
  salida.sort(
    (a, b) =>
      b.conteo.contenedores - a.conteo.contenedores || a.local.destino.localeCompare(b.local.destino, LOCALE)
  );
  return salida;
}

/** Orden del detalle de cada local: primero lo pendiente (sin predespacho) y al final lo despachado. */
const ORDEN_DETALLE: Record<EstadoSeguimiento, number> = { SIN: 0, OK: 1, ENV: 2, DESP: 3 };

/** Unión ordenada de los grupos de todos los locales. */
export function gruposDe(locales: readonly LocalSeguimiento[]): string[] {
  const s = new Set<string>();
  for (const l of locales) for (const g of l.grupos) s.add(g);
  return [...s].sort((a, b) => a.localeCompare(b, LOCALE));
}

/* ---------------- Fechas ---------------- */

/** "15/12/2026 10:30" (hora AR). */
export const fechaHora = (iso: string): string => fmtFechaHora.format(new Date(iso)).replace(",", "");

const fmtDiaMes = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "2-digit", timeZone: TIMEZONE });
/** "15/12" (hora AR). */
export const diaMes = (iso: string): string => fmtDiaMes.format(new Date(iso));

const fmtIsoAR = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIMEZONE,
});
/** Fecha calendario AR en 'YYYY-MM-DD' (para celdas de fecha del Excel). */
export const fechaIsoAR = (iso: string): string => fmtIsoAR.format(new Date(iso));

/** Opción del historial: "dd/mm/aaaa hh:mm · archivo · N cont." */
export const etiquetaImportacion = (i: Importacion): string =>
  `${fechaHora(i.importadoEn)} · ${i.archivo} · ${entero(i.contenedores)} cont.`;

/** "DP_ACEPTADO_TOT_OOLL" → "ACEPTADO TOT OOLL". */
export const estadoGuiaCorto = (e: string): string => e.replace(/^DP_/, "").replace(/_/g, " ");
