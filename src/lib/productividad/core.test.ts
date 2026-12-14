import { describe, expect, it } from "vitest";

import golden from "@/lib/productividad/__fixtures__/golden-core.json";
import {
  buildBase,
  dateParts,
  dayHours,
  group,
  horasPorDia,
  prod,
  selectObs,
  stats,
  type FilaCore,
  type Filtros,
  type Medida,
  type Metodo,
} from "@/lib/productividad/core";
import { HORARIO_DEFAULT, type Agrupacion } from "@/schemas/productividad/productividad";
import type { Articulo } from "@/schemas/productividad/base";

/**
 * Prueba de oro: `__fixtures__/golden-core.json` es la salida del motor ORIGINAL del reporte HTML
 * («Productividad del CD.html», objeto `Core`) sobre 3.747 filas reales (21/09–17/10/2026, nombres
 * anonimizados) en 4 combinaciones de método, medida, por jornada/hora, agrupaciones, mínimo de
 * unidades, atípicos, marcas y semanas excluidas. El port tiene que dar lo mismo.
 */

type CasoGolden = {
  id: string;
  groups: { name: string; procs: string[]; on: boolean; comb: "sum" | "max" }[];
  f: {
    method: Metodo;
    maxProcs: number;
    per: "j" | "h";
    measure: Medida;
    minUnits: number;
    outliers: boolean;
    hours?: number[];
    from?: string;
    to?: string;
    brands?: string[];
    exWeeks?: string[];
  };
  baseLen: number;
  regDays: number;
  obs: number;
  dropped: number;
  outliersOut: number;
  porProceso: Record<string, { w: number; h: number; ops: number; tot: number; prod: number | null; stats: Record<string, number | null> | null }>;
  muestraOps: [string, number, number | null][];
};

const ART: Record<string, Articulo> = { Ropa: "ROPA", Shoes: "SHOES", Materiales: "MATERIALES" };
const filas: FilaCore[] = (golden.rows as [string, string, string, string, string, number][]).map(
  ([n, d, m, p, a, u]) => ({ n, d, m, p, a: ART[a] ?? "ROPA", u }),
);
const casos = golden.casos as unknown as CasoGolden[];

const cerca = (a: number | null | undefined, b: number | null | undefined) => {
  if (a == null || b == null) return expect(a ?? null).toBe(b ?? null);
  return expect(a).toBeCloseTo(b, 9);
};

describe("motor de productividad: prueba de oro contra el reporte original", () => {
  it.each(casos.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const grupos: Agrupacion[] = c.groups.map((g, i) => ({ id: `g${i}`, ...g }));
    const { base } = buildBase(filas, grupos);
    expect(base).toHaveLength(c.baseLen);

    const f: Filtros = {
      from: c.f.from ?? null,
      to: c.f.to ?? null,
      brands: c.f.brands ? new Set(c.f.brands) : null,
      procs: null,
      tipos: null,
      exWeeks: c.f.exWeeks ? new Set(c.f.exWeeks) : null,
      exOps: null,
      method: c.f.method,
      maxProcs: c.f.maxProcs,
      hours: c.f.hours ?? null,
      per: c.f.per,
      measure: c.f.measure,
      minUnits: c.f.minUnits,
      outliers: c.f.outliers,
    };
    const ctx = selectObs(base, f);
    expect(ctx.regDays).toBe(c.regDays);
    expect(ctx.obs).toHaveLength(c.obs);
    expect(ctx.dropped).toBe(c.dropped);
    expect(ctx.outliersOut).toBe(c.outliersOut);

    const porProceso = group(ctx.obs, (o) => o.b.p);
    expect([...porProceso.keys()].sort()).toEqual(Object.keys(c.porProceso).sort());
    for (const [p, esperado] of Object.entries(c.porProceso)) {
      const a = porProceso.get(p);
      cerca(a?.w, esperado.w);
      cerca(a?.h, esperado.h);
      expect(a?.ops.size).toBe(esperado.ops);
      expect(a?.tot).toBe(esperado.tot);
      cerca(prod(a, c.f.measure), esperado.prod);
      const st = stats(a);
      for (const [k, v] of Object.entries(esperado.stats ?? {})) cerca(st?.[k as keyof typeof st] as number | null, v);
    }

    const porOperario = group(ctx.obs, (o) => o.b.k + "|" + o.b.p);
    for (const [k, w, pr] of c.muestraOps) {
      const a = porOperario.get(k);
      cerca(a?.w, w);
      cerca(prod(a, c.f.measure), pr);
    }
  });
});

describe("utilidades", () => {
  it("semana como NUM.DE.SEMANA de Excel (empieza domingo)", () => {
    expect(dateParts("2026-01-01")).toMatchObject({ wk: 1, dow: 4, wkKey: "2026-S01", wkStart: "2026-01-01" });
    expect(dateParts("2026-01-04")).toMatchObject({ wk: 2, dow: 0, wkStart: "2026-01-04" });
    expect(dateParts("2026-10-06")).toMatchObject({ moKey: "2026-10", dow: 2 });
  });

  it("horas productivas del horario base del reporte", () => {
    expect(dayHours(HORARIO_DEFAULT.days[1], 0)).toBe(8);
    expect(dayHours(HORARIO_DEFAULT.days[6], 0)).toBe(5);
    expect(dayHours(HORARIO_DEFAULT.days[1], 30)).toBe(7.5);
    expect(horasPorDia(HORARIO_DEFAULT.days, 0)).toEqual([5, 8, 8, 8, 8, 8, 5]);
    expect(horasPorDia([{ in: "", out: "", lIn: "", lOut: "" }, ...HORARIO_DEFAULT.days.slice(1)], 0)[0]).toBe(8);
  });

  it("medida Materiales (extensión del port)", () => {
    const { base } = buildBase(
      [
        { n: "Ana", d: "2026-10-06", m: "CHEEKY", p: "PICKING REPO", a: "MATERIALES", u: 30 },
        { n: "Ana", d: "2026-10-06", m: "CHEEKY", p: "PICKING REPO", a: "ROPA", u: 10 },
      ],
      [],
    );
    expect(base[0]).toMatchObject({ x: 30, r: 10, tot: 40, tipo: "Solo Ropa" });
    const ctx = selectObs(base, {
      from: null, to: null, brands: null, procs: null, tipos: null, exWeeks: null, exOps: null,
      method: "dia", maxProcs: 1, hours: null, per: "j", measure: "x", minUnits: 0, outliers: false,
    });
    expect(prod(group(ctx.obs, () => 1).get(1), "x")).toBe(30);
  });
});
