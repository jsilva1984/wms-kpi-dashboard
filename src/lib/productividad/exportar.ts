import {
  fD,
  MEDIDAS,
  METODOS,
  moLabel,
  procSort,
  type EstadoFiltros,
  type JornadaExcluida,
} from "@/lib/productividad/analisis";
import { group, prod, stats, type FilaBase, type Medida, type Seleccion } from "@/lib/productividad/core";
import type { Celda, Hoja } from "@/lib/productividad/escribirXlsx";
import type { ConfigProductividad } from "@/schemas/productividad/productividad";

/**
 * Hojas del "Exportar Excel" del tablero (port de `exportXlsx` del reporte HTML): Base corregida,
 * Resumen procesos, Mensual, Operarios y Filtros, + Excluidas (cantidades imposibles).
 * Agrega Materiales donde el original tenía Ropa y Shoes. Puro: lo prueba exportar.test.ts.
 */

export type EntradaExport = {
  base: readonly FilaBase[];
  names: ReadonlyMap<string, string>;
  sel: Seleccion;
  filtros: EstadoFiltros;
  config: ConfigProductividad;
  horas: readonly number[];
  excluidas: readonly JornadaExcluida[];
  generado?: Date;
};

type Fila = Celda[];

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0] as const;

const r2 = (v: number, d: number) => Number(v.toFixed(d));

export function nombreArchivo(f: EstadoFiltros): string {
  return `productividad_analisis_${f.from || "inicio"}_${f.to || "fin"}.xlsx`;
}

export function construirHojas(e: EntradaExport): Hoja[] {
  const { base, names, sel, filtros: F, config, horas, excluidas } = e;
  const m: Medida = F.measure;
  const porHora = F.per === "h";
  /** Productividad como la muestra el tablero: por jornada hacia arriba, por hora con 1 decimal. */
  const up = (v: number | null | undefined): number | null =>
    v == null ? null : porHora ? Math.round(v * 10) / 10 : Math.ceil(v - 1e-9);
  const pu = porHora ? " (u/hora)" : " (u/jornada)";
  const nombre = (k: string) => names.get(k) ?? k;

  // Base corregida: todas las filas, con la jornada y horas asignadas si entran en el análisis.
  const wOf = new Map(sel.obs.map((o) => [o.b, o.w] as const));
  const hOf = new Map(sel.obs.map((o) => [o.b, o.h] as const));
  const filasBase: Fila[] = [
    ["Clave compuesta", "Operario", "Fecha", "Semana", "Mes", "Marca", "Proceso", "Proceso WMS", "Ropa", "Shoes", "Materiales", "Total", "Tipo articulo", "Procesos día (marca)", "Procesos día (total)", "Jornada asignada", "Horas asignadas", "Incluida en el análisis"],
  ];
  for (const b of base) {
    const n = nombre(b.k);
    const w = wOf.get(b);
    const h = hOf.get(b);
    filasBase.push([
      n + b.d + b.m, n, { fecha: b.d }, b.wkn, moLabel(b.mo), b.m, b.p, b.orig, b.r, b.s, b.x, b.tot, b.tipo,
      b.nBrand, b.nDay, w != null ? r2(w, 4) : null, h != null ? r2(h, 2) : null, w != null ? "Sí" : "No",
    ]);
  }

  const obs = sel.obs;
  const procs = [...new Set(obs.map((o) => o.b.p))].sort(procSort);
  const months = [...new Set(obs.map((o) => o.b.mo))].sort();
  const gP = group(obs, (o) => o.b.p);
  const gPM = group(obs, (o) => o.b.p + "|" + o.b.mo);

  const resumen: Fila[] = [
    ["Proceso", "Jornadas", "Horas", "Operarios", "Unid. Ropa", "Unid. Shoes", "Unid. Materiales", "Unid. total", "Prod. Ropa" + pu, "Prod. Shoes" + pu, "Prod. Materiales" + pu, "Prod. total" + pu, "P25", "Mediana", "P75"],
  ];
  for (const p of procs) {
    const a = gP.get(p);
    if (!a) continue;
    const st = stats(a);
    resumen.push([
      p, r2(a.w, 2), r2(a.h, 1), a.ops.size, a.r, a.s, a.x, a.tot,
      up(prod(a, "r")), up(prod(a, "s")), up(prod(a, "x")), up(prod(a, "tot")), up(st?.p25), up(st?.p50), up(st?.p75),
    ]);
  }

  const mensual: Fila[] = [["Proceso", "Medida", ...months.map(moLabel)]];
  for (const p of procs) {
    const a = (mo: string) => gPM.get(p + "|" + mo);
    mensual.push([p, "Jornadas", ...months.map((mo) => {
      const g = a(mo);
      return g ? r2(g.w, 2) : null;
    })]);
    mensual.push([p, "Horas", ...months.map((mo) => {
      const g = a(mo);
      return g ? r2(g.h, 1) : null;
    })]);
    mensual.push([p, "Prod. " + MEDIDAS[m] + pu, ...months.map((mo) => up(prod(a(mo), m)))]);
  }

  const gOP = group(obs, (o) => o.b.p + "|" + o.b.k);
  const operarios: Fila[] = [
    ["Proceso", "Operario", "Jornadas", "Horas", "Unidades", "Productividad" + pu, "Índice vs equipo", "Mediana diaria", "Variabilidad"],
  ];
  for (const k of [...gOP.keys()].sort()) {
    const [p = "", op = ""] = k.split("|");
    const a = gOP.get(k);
    if (!a) continue;
    const st = stats(a);
    const pr = prod(a, m);
    const tp = prod(gP.get(p), m);
    operarios.push([
      p, nombre(op), r2(a.w, 2), r2(a.h, 1), m === "tot" ? a.tot : a[m], up(pr),
      tp && pr != null ? Math.round((pr / tp) * 100) : null, up(st?.p50), st?.cv != null ? r2(st.cv, 3) : null,
    ]);
  }

  const horario =
    ORDEN_SEMANA.map((i) => {
      const d = config.horario.days[i];
      if (!d) return "";
      return `${DIAS[i]} ${d.in}–${d.out}${d.lIn && d.lOut ? ` (almuerzo ${d.lIn}–${d.lOut})` : ""} = ${horas[i] ?? 0} h`;
    }).join(" · ") + (config.horario.pausa ? ` · otras pausas ${config.horario.pausa} min` : "");
  const agrupaciones =
    config.agrupaciones
      .filter((g) => g.on && g.procs.length)
      .map((g) => `${g.name} = ${g.procs.join(" + ")} (${g.comb === "max" ? "toma el mayor" : "suma"})`)
      .join(" · ") || "ninguna";
  const filtros: Fila[] = [
    ["Filtro", "Valor"],
    ["Período", fD(F.from) + " a " + fD(F.to)],
    ["Marcas", [...F.brands].join(", ")],
    ["Procesos", [...F.procs].join(", ")],
    ["Tipo de artículo", [...F.tipos].join(", ")],
    ["Jornadas que cuentan", METODOS[F.method].label],
    ["Procesos por día", F.method === "prorrateo" ? "todos (prorrateo)" : F.maxProcs >= 99 ? "cualquier cantidad" : "hasta " + F.maxProcs],
    ["Unidades", MEDIDAS[m]],
    ["Productividad por", porHora ? "hora" : "jornada"],
    ["Horario", horario],
    ["Agrupaciones", agrupaciones],
    ["Mínimo unidades por jornada", F.minUnits],
    ["Excluir atípicos", F.outliers ? "Sí" : "No"],
    ["Semanas excluidas", [...F.exWeeks].join(", ")],
    ["Operarios excluidos", [...F.exOps].map(nombre).join(", ")],
    ["Jornadas analizadas", r2(obs.reduce((s, o) => s + o.w, 0), 2)],
    ["Jornadas registradas", sel.regDays],
    ["Generado", (e.generado ?? new Date()).toLocaleString("es-AR")],
  ];

  const hojas: Hoja[] = [
    { nombre: "Base corregida", filas: filasBase, anchos: [30, 24, 11, 8, 8, 12, 18, 30], autofiltro: true },
    { nombre: "Resumen procesos", filas: resumen, anchos: [18] },
    { nombre: "Mensual", filas: mensual, anchos: [18, 26] },
    { nombre: "Operarios", filas: operarios, anchos: [18, 28], autofiltro: true },
    { nombre: "Filtros", filas: filtros, anchos: [28, 100] },
  ];
  if (excluidas.length) {
    hojas.push({
      nombre: "Excluidas",
      filas: [
        ["Fecha", "Operario", "Proceso", "Unidades", "Motivo"],
        ...excluidas.map((x): Fila => [{ fecha: x.d }, x.n, x.p, x.u, "Cantidad imposible (más de 1.000.000 en un día)"]),
      ],
      anchos: [11, 28, 18, 14, 48],
    });
  }
  return hojas;
}
