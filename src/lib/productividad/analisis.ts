import {
  MESES,
  nameKey,
  DOW,
  dateParts,
  type FilaBase,
  type FilaCore,
  type Filtros,
  type Medida,
  type Metodo,
  type TipoJornada,
} from "@/lib/productividad/core";
import { ARTICULOS } from "@/schemas/productividad/base";
import type { DatosProductividadResponse } from "@/schemas/productividad/productividad";

/**
 * Capa común de las vistas de análisis de Productividad del CD (puro, sin React):
 * decodifica los datos compactos de la API, arma el dominio de los filtros, el estado inicial
 * y los formatos. Mismas reglas y textos que el reporte HTML original.
 */

/* ---------------- Órdenes y etiquetas (del reporte) ---------------- */

export const PROC_ORDER = [
  "INGRESO", "CARGA INICIAL", "GUARDADO", "PICKING REPO", "FINISHING REPO", "PICKING ECOM",
  "FINISHING ECOM", "ECOM", "REMANENTE", "SEPARACION", "DEVOLUCIONES", "CONTEO CICLICO",
] as const;
export const BRAND_ORDER = ["CHEEKY", "CQQTQ", "AWADA", "FLY"] as const;
export const TIPO_ORDER: readonly TipoJornada[] = ["Solo Ropa", "Solo Shoes", "Mixto", "Solo Materiales", "Sin unidades"];
/** Los 5 procesos del reporte original (botón "Los 5 del reporte"). */
export const PROCESOS_REPORTE = ["PICKING ECOM", "PICKING REPO", "FINISHING ECOM", "FINISHING REPO", "CARGA INICIAL"] as const;

export const METODOS: Record<Metodo, { label: string; short: string }> = {
  dia: { label: "Dedicados en el día (recomendado)", short: "Dedicados en el día" },
  marca: { label: "Dedicados por marca (igual a tu reporte)", short: "Dedicados por marca" },
  prorrateo: { label: "Todas las jornadas, prorrateadas (estimado)", short: "Prorrateo" },
};
export const MEDIDAS: Record<Medida, string> = { tot: "Total", r: "Ropa", s: "Shoes", x: "Materiales" };
/** Menos jornadas que esto → pastilla "pocas jornadas". */
export const POCAS_JORNADAS = 10;

export function procSort(a: string, b: string): number {
  const ia = (PROC_ORDER as readonly string[]).indexOf(a);
  const ib = (PROC_ORDER as readonly string[]).indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
}

/* ---------------- Datos ---------------- */

/** Expande la respuesta compacta de la API a filas del motor (`{n,d,m,p,a,u}`). */
export function decodificar(datos: DatosProductividadResponse): FilaCore[] {
  if (!datos.d0) return [];
  const [y = 0, m = 1, d = 1] = datos.d0.split("-").map(Number);
  const d0 = Date.UTC(y, m - 1, d);
  const fechas = new Map<number, string>();
  const salida: FilaCore[] = new Array(datos.filas.length);
  for (let i = 0; i < datos.filas.length; i++) {
    const [iN, off, iM, iP, iA, u] = datos.filas[i] as [number, number, number, number, number, number];
    let iso = fechas.get(off);
    if (!iso) {
      iso = new Date(d0 + off * 864e5).toISOString().slice(0, 10);
      fechas.set(off, iso);
    }
    salida[i] = {
      n: datos.nombres[iN] ?? "SIN USUARIO",
      d: iso,
      m: datos.marcas[iM]?.nombre ?? "SIN MARCA",
      p: datos.procesos[iP] ?? "SIN PROCESO",
      a: ARTICULOS[iA] ?? "ROPA",
      u,
    };
  }
  return salida;
}

/* ---------------- Cantidades imposibles ---------------- */

/**
 * Tope de unidades de UNA persona en UN proceso en UN día. Por encima, el dato del WMS es un error
 * de registro (p. ej. Conteo cíclico con 260 millones o Guardado con 2,7 millones en un día) y la
 * jornada se excluye de todo el análisis. El mayor día real del historial es un INGRESO de ~776.000.
 * Un tope relativo ("100× la mediana") no sirve: en INGRESO conviven jornadas de 80 unidades con
 * recepciones legítimas de cientos de miles.
 */
export const UNIDADES_MAX_JORNADA = 1_000_000;

export type JornadaExcluida = { n: string; d: string; p: string; u: number };

/**
 * Separa las filas de jornadas operario · día · proceso cuyas unidades (todas las marcas y
 * artículos) superan UNIDADES_MAX_JORNADA. Se excluyen todas las filas de esa jornada.
 */
export function separarImposibles(
  filas: readonly FilaCore[],
  limite: number = UNIDADES_MAX_JORNADA,
): { validas: FilaCore[]; excluidas: JornadaExcluida[] } {
  const clave = (f: FilaCore) => nameKey(f.n) + "|" + f.d + "|" + f.p;
  const total = new Map<string, number>();
  for (const f of filas) total.set(clave(f), (total.get(clave(f)) ?? 0) + f.u);
  const malas = new Set([...total].filter(([, u]) => u > limite).map(([k]) => k));
  if (malas.size === 0) return { validas: [...filas], excluidas: [] };
  const excluidas = new Map<string, JornadaExcluida>();
  const validas: FilaCore[] = [];
  for (const f of filas) {
    const k = clave(f);
    if (!malas.has(k)) {
      validas.push(f);
      continue;
    }
    if (!excluidas.has(k)) excluidas.set(k, { n: f.n, d: f.d, p: f.p, u: total.get(k) ?? 0 });
  }
  return { validas, excluidas: [...excluidas.values()].sort((a, b) => b.u - a.u) };
}

/* ---------------- Dominio de los filtros ---------------- */

export type Semana = { k: string; s: string };

export type Dominio = {
  brands: string[];
  /** Color hex por marca (paleta categórica del tablero). */
  brandColor: Record<string, string>;
  procs: string[];
  /** Filas de la base por proceso (para el contador del selector). */
  pc: Map<string, number>;
  tipos: TipoJornada[];
  weeks: Semana[];
  /** [clave, nombre] ordenado por nombre. */
  ops: [string, string][];
  dmin: string | null;
  dmax: string | null;
};

/** Paleta categórica (Industrial Vibrant): azul, ámbar, verde, violeta, rosa, cian, naranja, lima. */
export const PALETA_MARCAS = ["#3B82F6", "#F59E0B", "#10B981", "#8B5CF6", "#F43F5E", "#06B6D4", "#F97316", "#84CC16"] as const;

export function construirDominio(base: readonly FilaBase[], names: ReadonlyMap<string, string>): Dominio {
  const cnt = (f: (b: FilaBase) => string) => {
    const m = new Map<string, number>();
    for (const b of base) m.set(f(b), (m.get(f(b)) ?? 0) + 1);
    return m;
  };
  const bc = cnt((b) => b.m);
  const pc = cnt((b) => b.p);
  const tc = cnt((b) => b.tipo);
  const brands = [...bc.keys()].sort((a, b) => {
    const ia = (BRAND_ORDER as readonly string[]).indexOf(a);
    const ib = (BRAND_ORDER as readonly string[]).indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (bc.get(b) ?? 0) - (bc.get(a) ?? 0);
  });
  const brandColor: Record<string, string> = {};
  brands.forEach((b, i) => (brandColor[b] = PALETA_MARCAS[i % PALETA_MARCAS.length] as string));
  const weeks = new Map<string, string>();
  for (const b of base) {
    const s = weeks.get(b.wk);
    if (!s || b.wkStart < s) weeks.set(b.wk, b.wkStart);
  }
  const tipos = TIPO_ORDER.filter((t) => tc.has(t));
  return {
    brands,
    brandColor,
    procs: [...pc.keys()].sort(procSort),
    pc,
    tipos,
    weeks: [...weeks.entries()].sort().map(([k, s]) => ({ k, s })),
    ops: [...names.entries()].sort((a, b) => a[1].localeCompare(b[1])),
    dmin: base[0]?.d ?? null,
    dmax: base[base.length - 1]?.d ?? null,
  };
}

/* ---------------- Estado de filtros ---------------- */

export type EstadoFiltros = {
  from: string;
  to: string;
  brands: Set<string>;
  procs: Set<string>;
  tipos: Set<TipoJornada>;
  method: Metodo;
  maxProcs: number;
  measure: Medida;
  per: "j" | "h";
  minUnits: number;
  outliers: boolean;
  exWeeks: Set<string>;
  exOps: Set<string>;
};

/** Valores iniciales del reporte: todo el período, todas las marcas y procesos, dedicados en el día. */
export function filtrosIniciales(dom: Dominio, per: "j" | "h" = "j"): EstadoFiltros {
  return {
    from: dom.dmin ?? "",
    to: dom.dmax ?? "",
    brands: new Set(dom.brands),
    procs: new Set(dom.procs),
    tipos: new Set(dom.tipos.filter((t) => t !== "Sin unidades" || dom.tipos.length === 1)),
    method: "dia",
    maxProcs: 1,
    measure: "tot",
    per,
    minUnits: 0,
    outliers: false,
    exWeeks: new Set(),
    exOps: new Set(),
  };
}

/** Período rápido: primer día del mes de hace N−1 meses respecto de `dmax` (como el reporte). */
export function desdeMesesAtras(dmax: string, meses: number, dmin: string): string {
  const [y = 0, m = 1] = dmax.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - meses + 1, 1)).toISOString().slice(0, 10);
  return d < dmin ? dmin : d;
}

export function aFiltrosCore(f: EstadoFiltros, horas: readonly number[]): Filtros {
  return {
    from: f.from || null,
    to: f.to || null,
    brands: f.brands,
    procs: f.procs,
    tipos: f.tipos,
    exWeeks: f.exWeeks,
    exOps: f.exOps,
    method: f.method,
    maxProcs: f.maxProcs,
    hours: horas,
    per: f.per,
    measure: f.measure,
    minUnits: f.minUnits,
    outliers: f.outliers,
  };
}

/* ---------------- Formatos (es-AR, como el reporte) ---------------- */

const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const fN = (n: number | null | undefined): string => (n == null || !isFinite(n) ? "–" : NF.format(Math.round(n)));
/** Jornadas: entero si es entero, si no con un decimal. */
export const fJ = (n: number | null | undefined): string =>
  n == null || !isFinite(n) ? "–" : Math.abs(n - Math.round(n)) < 1e-6 ? NF.format(Math.round(n)) : NF1.format(n);
/**
 * Productividad: por jornada se redondea hacia arriba (REDONDEAR.MAS, como el reporte); por hora,
 * con un decimal si es menor a 100.
 */
export function fP(n: number | null | undefined, per: "j" | "h"): string {
  if (n == null || !isFinite(n)) return "–";
  if (per === "h") return n < 100 ? NF1.format(Math.round(n * 10) / 10) : NF.format(Math.round(n));
  return NF.format(Math.ceil(n - 1e-9) || 0);
}
export const fHs = (n: number | null | undefined): string =>
  n == null || !isFinite(n) ? "–" : NF1.format(n).replace(/,0$/, "") + " h";
export const fPct = (n: number | null | undefined): string =>
  n == null || !isFinite(n) ? "–" : NF.format(Math.round(n * 100)) + "%";
export const fD = (iso: string | null | undefined): string =>
  iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "–";
export const fDs = (iso: string | null | undefined): string => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "–");
export const moLabel = (k: string): string => (MESES[Number(k.slice(5, 7)) - 1] ?? "") + " " + k.slice(2, 4);
export const unidadProd = (per: "j" | "h"): string => (per === "h" ? "u/hora" : "u/jornada");
export const etiquetaPer = (per: "j" | "h"): string => (per === "h" ? "por hora productiva" : "por jornada-persona");
export const etiquetaMedida = (m: Medida): string => (m === "tot" ? "unidades" : "unidades de " + MEDIDAS[m].toLowerCase());

/* ---------------- Períodos (Evolución) ---------------- */

export type Agrupar = "mo" | "wk" | "d" | "dow";
const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"] as const;

/** Clave del período de una fila de la base. */
export function clavePeriodo(b: FilaBase, g: Agrupar): string {
  return g === "wk" ? b.wk : g === "d" ? b.d : g === "dow" ? String(b.dow) : b.mo;
}
export function etiquetaPeriodo(g: Agrupar, k: string, weeks: readonly Semana[]): string {
  if (g === "mo") return moLabel(k);
  if (g === "wk") {
    const w = weeks.find((x) => x.k === k);
    return "S" + k.slice(-2) + (w ? " " + fDs(w.s) : "");
  }
  if (g === "d") return fDs(k);
  return DOW[Number(k)] ?? k;
}
export function tituloPeriodo(g: Agrupar, k: string, weeks: readonly Semana[]): string {
  if (g === "mo") return (MESES_LARGOS[Number(k.slice(5, 7)) - 1] ?? "") + " " + k.slice(0, 4);
  if (g === "wk") {
    const w = weeks.find((x) => x.k === k);
    return "Semana " + Number(k.slice(-2)) + (w ? " (desde " + fD(w.s) + ")" : "");
  }
  if (g === "d") return (DOW[dateParts(k).dow] ?? "") + " " + fD(k);
  return DIAS_LARGOS[Number(k)] ?? k;
}
/** Orden de períodos; día de la semana empieza el lunes. */
export function ordenarPeriodos(g: Agrupar, claves: Iterable<string>): string[] {
  const arr = [...new Set(claves)];
  if (g === "dow") return arr.map(Number).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(String);
  return arr.sort();
}
