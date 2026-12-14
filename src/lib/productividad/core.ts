import type { Agrupacion, DiaHorario } from "@/schemas/productividad/productividad";
import type { Articulo } from "@/schemas/productividad/base";

/**
 * Motor de cálculo de "Productividad del CD": port 1:1 del núcleo del reporte HTML original
 * (`Core` en «Productividad del CD.html»). Puro, sin dependencias de React ni del navegador.
 * La prueba de oro (`core.test.ts`) compara contra la salida del motor original.
 *
 * Única extensión: la medida `x` (Materiales), que el original ya calculaba en la base pero no
 * ofrecía como medida.
 */

/* ---------------- Tipos ---------------- */

/** Fila operario · fecha · marca · proceso · artículo (equivalente a `{n,d,m,p,a,u}` del original). */
export type FilaCore = { n: string; d: string; m: string; p: string; a: Articulo; u: number };

export type TipoJornada = "Mixto" | "Solo Shoes" | "Solo Ropa" | "Solo Materiales" | "Sin unidades";

/** Fila de la base corregida: operario · fecha · marca · proceso (agrupado), Ropa/Shoes/Materiales. */
export type FilaBase = {
  /** Clave del operario (sin acentos, mayúsculas). */
  k: string;
  d: string;
  m: string;
  p: string;
  r: number;
  s: number;
  x: number;
  tot: number;
  /** Procesos originales del WMS que quedaron en `p` ("PICKING ECOM + FINISHING ECOM"). */
  orig: string;
  /** Procesos del operario en el día y la marca. */
  nBrand: number;
  /** Procesos distintos del operario en el día (todas las marcas). */
  nDay: number;
  /** Parte de la jornada del proceso que corresponde a esta marca. */
  share: number;
  tipo: TipoJornada;
  mo: string;
  wk: string;
  wkStart: string;
  dow: number;
  wkn: number;
};

export type Medida = "tot" | "r" | "s" | "x";
export type Metodo = "dia" | "marca" | "prorrateo";

export type Filtros = {
  from: string | null;
  to: string | null;
  brands: ReadonlySet<string> | null;
  procs: ReadonlySet<string> | null;
  tipos: ReadonlySet<TipoJornada> | null;
  exWeeks: ReadonlySet<string> | null;
  exOps: ReadonlySet<string> | null;
  method: Metodo;
  maxProcs: number;
  /** Horas productivas por día de la semana (0 = domingo); null = 8 h. */
  hours: readonly number[] | null;
  per: "j" | "h";
  measure: Medida;
  minUnits: number;
  outliers: boolean;
};

/** Observación: una fila de la base con su peso en jornadas (`w`) y su productividad. */
export type Observacion = {
  b: FilaBase;
  w: number;
  h: number;
  den: number;
  vj: number;
  vt: number;
  v: number;
};

export type Seleccion = { obs: Observacion[]; regDays: number; dropped: number; outliersOut: number };

export type Grupo = {
  r: number;
  s: number;
  x: number;
  tot: number;
  w: number;
  h: number;
  den: number;
  n: number;
  ops: Set<string>;
  days: Set<string>;
  vals: [number, number][];
};

export type Estadisticas = {
  p10: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p90: number | null;
  min: number;
  max: number;
  mean: number;
  cv: number | null;
};

/* ---------------- Utilidades ---------------- */

export const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"] as const;
export const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const ART_COL: Record<Articulo, "r" | "s" | "x"> = { ROPA: "r", SHOES: "s", MATERIALES: "x" };

export function cleanName(s: unknown): string {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}
export function nameKey(s: unknown): string {
  return cleanName(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}
export function titleCase(s: unknown): string {
  return cleanName(s)
    .toLowerCase()
    .replace(/(^|[\s'-])(\S)/g, (_m, a: string, b: string) => a + b.toUpperCase());
}
const pad = (n: number): string => (n < 10 ? "0" + n : "" + n);

export type PartesFecha = { y: number; m: number; d: number; dow: number; wk: number; wkKey: string; wkStart: string; moKey: string };

/** Semana igual a NUM.DE.SEMANA de Excel (empieza el domingo; la del 1/1 es la 1). */
export function dateParts(iso: string): PartesFecha {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  const dt = Date.UTC(y, m - 1, d);
  const jan1 = Date.UTC(y, 0, 1);
  const jan1dow = new Date(jan1).getUTCDay();
  const doy = Math.round((dt - jan1) / 864e5);
  const wk = Math.floor((doy + jan1dow) / 7) + 1;
  const dow = new Date(dt).getUTCDay();
  const ws = Math.max(jan1, dt - dow * 864e5);
  const wsd = new Date(ws);
  return {
    y, m, d, dow, wk,
    wkKey: y + "-S" + pad(wk),
    wkStart: wsd.getUTCFullYear() + "-" + pad(wsd.getUTCMonth() + 1) + "-" + pad(wsd.getUTCDate()),
    moKey: y + "-" + pad(m),
  };
}

/* ---------------- Base corregida ---------------- */

/**
 * Una fila por operario · fecha · marca · proceso, con Ropa / Shoes / Materiales en columnas,
 * tipo de jornada y cantidad de procesos del día. Las agrupaciones activas renombran sus procesos
 * al nombre del grupo (`sum` suma, `max` toma el mayor de los procesos agrupados).
 */
export function buildBase(
  rows: readonly FilaCore[],
  groups: readonly Agrupacion[] | null,
): { base: FilaBase[]; names: Map<string, string> } {
  const gmap = new Map<string, { name: string; comb: "sum" | "max" }>();
  for (const g of groups ?? []) {
    if (!g || !g.on) continue;
    const nm = cleanName(g.name).toUpperCase();
    if (!nm) continue;
    for (const p of g.procs ?? []) if (!gmap.has(p)) gmap.set(p, { name: nm, comb: g.comb === "max" ? "max" : "sum" });
  }
  type Etapa = { k: string; d: string; m: string; p: string; a: Articulo; u: number };
  const stage = new Map<string, Etapa>();
  const names = new Map<string, string>();
  for (const r of rows) {
    const k = nameKey(r.n);
    if (!names.has(k)) names.set(k, titleCase(r.n));
    const id = k + "|" + r.d + "|" + r.m + "|" + r.p + "|" + r.a;
    const e = stage.get(id);
    if (e) e.u += r.u;
    else stage.set(id, { k, d: r.d, m: r.m, p: r.p, a: r.a, u: r.u });
  }
  type Acum = { k: string; d: string; m: string; p: string; r: number; s: number; x: number; orig: Set<string>; mx: { r: number; s: number; x: number } | null };
  const map = new Map<string, Acum>();
  for (const e of stage.values()) {
    const g = gmap.get(e.p);
    const P = g ? g.name : e.p;
    const id = e.k + "|" + e.d + "|" + e.m + "|" + P;
    let b = map.get(id);
    if (!b) {
      b = { k: e.k, d: e.d, m: e.m, p: P, r: 0, s: 0, x: 0, orig: new Set(), mx: null };
      map.set(id, b);
    }
    b.orig.add(e.p);
    const col = ART_COL[e.a] ?? "r";
    if (g && g.comb === "max") {
      if (!b.mx) b.mx = { r: 0, s: 0, x: 0 };
      b.mx[col] = Math.max(b.mx[col], e.u);
    } else b[col] += e.u;
  }
  const parcial = [...map.values()].map((b) => {
    if (b.mx) {
      b.r += b.mx.r;
      b.s += b.mx.s;
      b.x += b.mx.x;
    }
    return { k: b.k, d: b.d, m: b.m, p: b.p, r: b.r, s: b.s, x: b.x, orig: [...b.orig].sort().join(" + ") };
  });
  const cBrand = new Map<string, number>();
  const cDayP = new Map<string, Set<string>>();
  const sumKDP = new Map<string, number>();
  const cntKDP = new Map<string, number>();
  for (const b of parcial) {
    const tot = b.r + b.s + b.x;
    const kb = b.k + "|" + b.d + "|" + b.m;
    cBrand.set(kb, (cBrand.get(kb) ?? 0) + 1);
    const kd = b.k + "|" + b.d;
    let set = cDayP.get(kd);
    if (!set) {
      set = new Set();
      cDayP.set(kd, set);
    }
    set.add(b.p);
    const kp = kd + "|" + b.p;
    sumKDP.set(kp, (sumKDP.get(kp) ?? 0) + tot);
    cntKDP.set(kp, (cntKDP.get(kp) ?? 0) + 1);
  }
  const partsCache = new Map<string, PartesFecha>();
  const base: FilaBase[] = parcial.map((b) => {
    const tot = b.r + b.s + b.x;
    const kp = b.k + "|" + b.d + "|" + b.p;
    const sm = sumKDP.get(kp) ?? 0;
    let pp = partsCache.get(b.d);
    if (!pp) {
      pp = dateParts(b.d);
      partsCache.set(b.d, pp);
    }
    const tipo: TipoJornada =
      b.r > 0 && b.s > 0 ? "Mixto" : b.s > 0 ? "Solo Shoes" : b.r > 0 ? "Solo Ropa" : b.x > 0 ? "Solo Materiales" : "Sin unidades";
    return {
      ...b,
      tot,
      nBrand: cBrand.get(b.k + "|" + b.d + "|" + b.m) ?? 1,
      nDay: cDayP.get(b.k + "|" + b.d)?.size ?? 1,
      share: sm > 0 ? tot / sm : 1 / (cntKDP.get(kp) ?? 1),
      tipo,
      mo: pp.moKey,
      wk: pp.wkKey,
      wkStart: pp.wkStart,
      dow: pp.dow,
      wkn: pp.wk,
    };
  });
  base.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return { base, names };
}

/* ---------------- Estadística ---------------- */

/** Cuantil ponderado de `sorted` = [[valor, peso], …] ordenado por valor. */
export function wQuantile(sorted: readonly (readonly [number, number])[], q: number): number | null {
  let tot = 0;
  for (const p of sorted) tot += p[1];
  if (!tot) return null;
  const target = q * tot;
  let cum = 0;
  for (const p of sorted) {
    cum += p[1];
    if (cum >= target - 1e-9) return p[0];
  }
  return sorted[sorted.length - 1]?.[0] ?? null;
}

export function toMin(t: string | null | undefined): number | null {
  const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Horas productivas de un día: (salida − entrada) − almuerzo − otras pausas. */
export function dayHours(d: DiaHorario | null | undefined, pausaMin: number): number {
  if (!d) return 0;
  const a = toMin(d.in);
  const b = toMin(d.out);
  if (a == null || b == null || b <= a) return 0;
  let mins = b - a;
  const la = toMin(d.lIn);
  const lb = toMin(d.lOut);
  if (la != null && lb != null && lb > la) mins -= Math.max(0, Math.min(b, lb) - Math.max(a, la));
  mins -= pausaMin || 0;
  return Math.max(0, mins / 60);
}

/** Horas por día de la semana; un día sin horario válido usa el del lunes (o 8 h). */
export function horasPorDia(days: readonly DiaHorario[], pausa: number): number[] {
  const ref = dayHours(days[1], pausa) || 8;
  return days.map((d) => dayHours(d, pausa) || ref);
}

export function measureOf(b: Pick<FilaBase, "r" | "s" | "x" | "tot">, m: Medida): number {
  return m === "r" ? b.r : m === "s" ? b.s : m === "x" ? b.x : b.tot;
}

/* ---------------- Selección de jornadas ---------------- */

/**
 * Aplica filtros y el método de jornada. Devuelve observaciones `{b, w, v, vt}`:
 * w = jornadas-persona que aporta la fila, v = unidades de la medida / denominador.
 */
export function selectObs(base: readonly FilaBase[], f: Filtros): Seleccion {
  const pre: Observacion[] = [];
  const regDays = new Set<string>();
  const hours = f.hours;
  const perHour = f.per === "h";
  for (const b of base) {
    if (f.from && b.d < f.from) continue;
    if (f.to && b.d > f.to) continue;
    if (f.brands && !f.brands.has(b.m)) continue;
    if (f.procs && !f.procs.has(b.p)) continue;
    if (f.tipos && !f.tipos.has(b.tipo)) continue;
    if (f.exWeeks && f.exWeeks.has(b.wk)) continue;
    if (f.exOps && f.exOps.has(b.k)) continue;
    regDays.add(b.k + "|" + b.d);
    let w: number;
    if (f.method === "prorrateo") w = b.share / b.nDay;
    else if (f.method === "dia") {
      if (b.nDay > f.maxProcs) continue;
      w = b.share;
    } else {
      if (b.nBrand > f.maxProcs) continue;
      w = 1;
    }
    if (!(w > 0)) continue;
    const h = w * (hours ? (hours[b.dow] ?? 8) : 8);
    const den = perHour ? h : w;
    if (!(den > 0)) continue;
    pre.push({ b, w, h, den, vj: b.tot / w, vt: b.tot / den, v: measureOf(b, f.measure) / den });
  }
  let obs = f.minUnits > 0 ? pre.filter((o) => o.vj >= f.minUnits) : pre;
  let outliersOut = 0;
  if (f.outliers) {
    const byP = new Map<string, [number, number][]>();
    for (const o of obs) {
      let a = byP.get(o.b.p);
      if (!a) {
        a = [];
        byP.set(o.b.p, a);
      }
      a.push([o.vt, o.den]);
    }
    const fences = new Map<string, [number, number]>();
    byP.forEach((arr, p) => {
      arr.sort((a, b) => a[0] - b[0]);
      const q1 = wQuantile(arr, 0.25) ?? 0;
      const q3 = wQuantile(arr, 0.75) ?? 0;
      const iqr = q3 - q1;
      fences.set(p, [q1 - 1.5 * iqr, q3 + 1.5 * iqr]);
    });
    const before = obs.length;
    obs = obs.filter((o) => {
      const fz = fences.get(o.b.p);
      return !fz || (o.vt >= fz[0] && o.vt <= fz[1]);
    });
    outliersOut = before - obs.length;
  }
  return { obs, regDays: regDays.size, dropped: pre.length - obs.length, outliersOut };
}

/* ---------------- Agregados ---------------- */

export function group<K>(obs: readonly Observacion[], keyFn: (o: Observacion) => K | null | undefined): Map<K, Grupo> {
  const g = new Map<K, Grupo>();
  for (const o of obs) {
    const key = keyFn(o);
    if (key == null) continue;
    let a = g.get(key);
    if (!a) {
      a = { r: 0, s: 0, x: 0, tot: 0, w: 0, h: 0, den: 0, n: 0, ops: new Set(), days: new Set(), vals: [] };
      g.set(key, a);
    }
    a.r += o.b.r;
    a.s += o.b.s;
    a.x += o.b.x;
    a.tot += o.b.tot;
    a.w += o.w;
    a.h += o.h;
    a.den += o.den;
    a.n++;
    a.ops.add(o.b.k);
    a.days.add(o.b.d);
    a.vals.push([o.v, o.den]);
  }
  return g;
}

/** Productividad del grupo en la medida `m` (unidades ÷ denominador). */
export function prod(a: Grupo | null | undefined, m: Medida): number | null {
  if (!a || !a.den) return null;
  return measureOf(a, m) / a.den;
}

/** Percentiles ponderados, promedio y coeficiente de variación de la productividad por jornada. */
export function stats(a: Grupo | null | undefined): Estadisticas | null {
  if (!a || !a.vals.length) return null;
  const s = a.vals.slice().sort((x, y) => x[0] - y[0]);
  let sw = 0;
  let m1 = 0;
  for (const [v, w] of s) {
    sw += w;
    m1 += v * w;
  }
  const mean = m1 / sw;
  let m2 = 0;
  for (const [v, w] of s) m2 += w * (v - mean) * (v - mean);
  const sd = Math.sqrt(m2 / sw);
  return {
    p10: wQuantile(s, 0.1),
    p25: wQuantile(s, 0.25),
    p50: wQuantile(s, 0.5),
    p75: wQuantile(s, 0.75),
    p90: wQuantile(s, 0.9),
    min: s[0]?.[0] ?? 0,
    max: s[s.length - 1]?.[0] ?? 0,
    mean,
    cv: mean ? sd / mean : null,
  };
}
