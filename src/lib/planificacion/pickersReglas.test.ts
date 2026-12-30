import { describe, expect, it } from "vitest";

import { OlaPickersSchema, type PisoResumen } from "@/schemas/planificacion/pickers";

import { nombreDeOla } from "./grtReglas";
import {
  FilaPickingWmsSchema,
  RespuestaAsignarWmsSchema,
  RespuestaGuardarWmsSchema,
  ResumenWmsSchema,
  calcularOla,
  esDelTablero,
  esOlaAsignable,
  fechaIsoDe,
  nombreAgrupacionDe,
  olaBaseDe,
  pickersPorPiso,
  pickersWmsPorPiso,
  reglaDe,
  textoMensajes,
  type OlaBase,
} from "./pickersReglas";

const piso = (n: number, unidades: number): PisoResumen => ({ piso: n, unidades, posiciones: unidades, contenedores: unidades });

const base = (nombre: string, o: Partial<OlaBase> = {}): OlaBase => ({
  pickingId: 128266,
  nombre,
  tipoOrden: "B2B",
  fecha: "2026-12-18T13:00:00.000Z",
  pedidos: 3,
  unidades: 0,
  ...o,
});

describe("nombreAgrupacionDe y reglaDe", () => {
  it("saca el prefijo numérico", () => {
    expect(nombreAgrupacionDe("128266-RETIRA CQ")).toBe("RETIRA CQ");
    expect(nombreAgrupacionDe("128265-RETIRA C/P CQ")).toBe("RETIRA C/P CQ");
    expect(nombreAgrupacionDe("SIN PREFIJO")).toBe("SIN PREFIJO");
  });

  it("C/P como palabra → cal_perf", () => {
    expect(reglaDe("128265-RETIRA C/P CQ")).toBe("cal_perf");
    expect(reglaDe("C/P LUN")).toBe("cal_perf");
    expect(reglaDe("128000-MIE c/p")).toBe("cal_perf");
  });

  it("sin C/P → resto", () => {
    expect(reglaDe("128266-RETIRA CQ")).toBe("resto");
    expect(reglaDe("CQ PRODUCTO")).toBe("resto");
    expect(reglaDe("ABC/PQ")).toBe("resto");
  });
});

describe("pickersPorPiso", () => {
  it("CAL/PERF: piso 1 → 1, piso 3 → cada 250, otro → cada 200, 0 u. → 0", () => {
    expect(pickersPorPiso("cal_perf", [piso(1, 45), piso(2, 201), piso(3, 755), piso(4, 0)])).toEqual([
      { piso: 1, pickers: 1 },
      { piso: 2, pickers: 2 },
      { piso: 3, pickers: 4 },
      { piso: 4, pickers: 0 },
    ]);
  });

  it("Resto: cada 200 por piso", () => {
    expect(pickersPorPiso("resto", [piso(1, 200), piso(2, 201), piso(3, 0)])).toEqual([
      { piso: 1, pickers: 1 },
      { piso: 2, pickers: 2 },
      { piso: 3, pickers: 0 },
    ]);
  });
});

describe("calcularOla", () => {
  it("800 u. CAL/PERF (piso 1: 45, piso 3: 755) → 5 pickers", () => {
    const ola = calcularOla(base("128265-RETIRA C/P CQ"), [piso(3, 755), piso(1, 45)]);
    expect(ola.regla).toBe("cal_perf");
    expect(ola.nombreAgrupacion).toBe("RETIRA C/P CQ");
    expect(ola.unidades).toBe(800);
    expect(ola.pisos.map((p) => p.piso)).toEqual([1, 3]);
    expect(ola.pickersPorPiso).toEqual([
      { piso: 1, pickers: 1 },
      { piso: 3, pickers: 4 },
    ]);
    expect(ola.pickersSinTope).toBe(5);
    expect(ola.pickers).toBe(5);
    expect(OlaPickersSchema.safeParse(ola).success).toBe(true);
  });

  it("Resto 78/108/30/41 → 4 pickers", () => {
    const ola = calcularOla(base("128266-RETIRA CQ"), [piso(1, 78), piso(2, 108), piso(3, 30), piso(4, 41)]);
    expect(ola.regla).toBe("resto");
    expect(ola.nombreAgrupacion).toBe("RETIRA CQ");
    expect(ola.unidades).toBe(257);
    expect(ola.pickersSinTope).toBe(4);
    expect(ola.pickers).toBe(4);
  });

  it("Resto 900/1200/500/400 → 16 sin tope, 12 con tope", () => {
    const ola = calcularOla(base("128267-LUN CHK"), [piso(1, 900), piso(2, 1200), piso(3, 500), piso(4, 400)]);
    expect(ola.pickersSinTope).toBe(16);
    expect(ola.pickers).toBe(12);
    expect(OlaPickersSchema.safeParse(ola).success).toBe(true);
  });

  it("sin pisos: usa las unidades de find_by y deja 1 picker", () => {
    const ola = calcularOla(base("128268-X", { unidades: 30 }), []);
    expect(ola.unidades).toBe(30);
    expect(ola.pickersSinTope).toBe(0);
    expect(ola.pickers).toBe(1);
  });

  it("nombre solo con prefijo: no queda vacío", () => {
    expect(calcularOla(base("128269-"), [piso(1, 10)]).nombreAgrupacion).toBe("128269-");
  });
});

describe("pickersWmsPorPiso", () => {
  it("cuenta pickers distintos por piso", () => {
    const m = pickersWmsPorPiso([
      { piso: 1, pasillo: 2, unidades: 6, pickerNumero: 1 },
      { piso: 1, pasillo: 3, unidades: 6, pickerNumero: 1 },
      { piso: 3, pasillo: 1, unidades: 100, pickerNumero: 2 },
      { piso: 3, pasillo: 2, unidades: 100, pickerNumero: 3 },
    ]);
    expect(m.get(1)).toBe(1);
    expect(m.get(3)).toBe(2);
    expect(m.get(2)).toBeUndefined();
  });
});

describe("esOlaAsignable", () => {
  const fila = { estado: "PI_PENDIENTE", tipo: "OLA", tipo_orden: "B2B", agrupacion_nombre: null };
  it("PI_PENDIENTE, OLA, REP/B2B, sin agrupación", () => {
    expect(esOlaAsignable(fila)).toBe(true);
    expect(esOlaAsignable({ ...fila, tipo_orden: "REP", agrupacion_nombre: "  " })).toBe(true);
  });
  it("descarta el resto", () => {
    expect(esOlaAsignable({ ...fila, estado: "PI_EN_CURSO" })).toBe(false);
    expect(esOlaAsignable({ ...fila, tipo: "PEDIDO" })).toBe(false);
    expect(esOlaAsignable({ ...fila, tipo_orden: "ECOM" })).toBe(false);
    expect(esOlaAsignable({ ...fila, tipo_orden: "ECOM", mod_ecom: "SM" })).toBe(false);
    expect(esOlaAsignable({ ...fila, agrupacion_nombre: "1606 - RETIRA CQ" })).toBe(false);
  });
});

describe("schemas crudos del WMS", () => {
  it("fila de find_by tolerante", () => {
    const f = FilaPickingWmsSchema.parse({
      pickingId: "128266",
      nombre: "128266-RETIRA CQ",
      estado: "PI_PENDIENTE",
      tipo: "OLA",
      tipo_orden: "B2B",
      fecha: "2026-12-18 10:15:00",
      pedidos: 3,
      unidades_requeridas: null,
      otro: "x",
    });
    expect(f.pickingId).toBe(128266);
    expect(f.unidades_requeridas).toBe(0);
    expect(f.agrupacion_nombre).toBeNull();
    expect(esOlaAsignable(f)).toBe(true);
    expect(olaBaseDe(f, "2026-12-18T00:00:00.000Z").fecha).toBe("2026-12-18T13:15:00.000Z");
  });

  it("resumen, asignar y guardar", () => {
    expect(ResumenWmsSchema.parse([{ piso: 1, unidades: 6, posiciones: 4, contenedores: 4 }])).toHaveLength(1);
    const a = RespuestaAsignarWmsSchema.parse({ resultado: "EXITO", mensajes: [], asignaciones: [{ piso: 1, pasillo: 2, unidades: 6, pickerNumero: 1 }] });
    expect(a.asignaciones).toEqual([{ piso: 1, pasillo: 2, unidades: 6, pickerNumero: 1 }]);
    expect(RespuestaAsignarWmsSchema.parse({ resultado: "ERROR", mensajes: null }).asignaciones).toEqual([]);
    expect(RespuestaGuardarWmsSchema.parse({ resultado: "EXITO" }).mensajes).toEqual([]);
  });

  it("textoMensajes limpia HTML y @", () => {
    expect(textoMensajes(["<b>No se pudo</b>", "@Sin stock", ""])).toBe("No se pudo · Sin stock");
  });
});

describe("fechaIsoDe", () => {
  it("entiende los formatos del WMS", () => {
    expect(fechaIsoDe("2026-12-18T10:15:00-03:00")).toBe("2026-12-18T13:15:00.000Z");
    expect(fechaIsoDe("18/12/2026 10:15")).toBe("2026-12-18T13:15:00.000Z");
    expect(fechaIsoDe("2026-12-18")).toBe("2026-12-18T03:00:00.000Z");
    expect(fechaIsoDe(Date.UTC(2026, 11, 18, 13, 15))).toBe("2026-12-18T13:15:00.000Z");
    expect(fechaIsoDe("cualquier cosa")).toBeNull();
    expect(fechaIsoDe(null)).toBeNull();
  });
});

describe("Ecom (21/12): SU/MU, 1 picker cada 120 u. por piso", () => {
  const fila = { estado: "PI_PENDIENTE", tipo: "OLA", tipo_orden: "ECOM", agrupacion_nombre: null };
  it("esOlaAsignable: Ecom SU y MU sí, SM no", () => {
    expect(esOlaAsignable({ ...fila, mod_ecom: "SU" })).toBe(true);
    expect(esOlaAsignable({ ...fila, mod_ecom: "mu" })).toBe(true);
    expect(esOlaAsignable({ ...fila, mod_ecom: "SM" })).toBe(false);
    expect(esOlaAsignable({ ...fila, mod_ecom: null })).toBe(false);
  });
  it("reglaDe y calcularOla", () => {
    expect(reglaDe("128500-INTRA SU 21/12", "ECOM")).toBe("ecom");
    expect(reglaDe("128500-INTRA C/P", "ecom")).toBe("ecom");
    const ola = calcularOla(base("128500-INTRA SU 21/12", { tipoOrden: "ECOM" }), [piso(1, 120), piso(2, 121), piso(3, 5), piso(4, 0)]);
    expect(ola.regla).toBe("ecom");
    expect(ola.pickersPorPiso).toEqual([
      { piso: 1, pickers: 1 },
      { piso: 2, pickers: 2 },
      { piso: 3, pickers: 1 },
      { piso: 4, pickers: 0 },
    ]);
    expect(ola.pickers).toBe(4);
  });
});

describe("esDelTablero (casos reales del 21/12)", () => {
  // Fin de cada envío según planificar_grt_planes / olas_ecom_olas.
  const envios = [
    { origen: "grt" as const, nombres: ["MAR CHK 2", "MAR C/P CHK 2"], desde: "2026-12-21T11:41:06Z", hasta: "2026-12-21T11:41:06Z" },
    { origen: "grt" as const, nombres: ["RETIRA CQ"], desde: "2026-12-21T13:28:40Z", hasta: "2026-12-21T13:28:40Z" },
    { origen: "ecom" as const, nombres: ["INTRA SU 21/12"], desde: "2026-12-21T12:19:40Z", hasta: "2026-12-21T12:19:50Z" },
  ];
  const ola = (nombre: string, fecha: string | null) => ({ nombre, fecha });
  it("mismo nombre (o con su letra) dentro de la ventana → del tablero", () => {
    expect(esDelTablero(ola("128482-RETIRA CQ", "2026-12-21T13:28:39.000+00:00"), envios)).toBe(true);
    expect(esDelTablero(ola("128397-MAR CHK 2A", "2026-12-21T11:40:12.000+00:00"), envios)).toBe(true);
    expect(esDelTablero(ola("128398-MAR CHK 2B", "2026-12-21T11:40:55.000+00:00"), envios)).toBe(true);
    expect(esDelTablero(ola("128396-MAR C/P CHK 2", "2026-12-21T11:39:28.000+00:00"), envios)).toBe(true);
    expect(esDelTablero(ola("128600-INTRA SU 21/12 ", "2026-12-21T12:19:45.000+00:00"), envios)).toBe(true);
  });
  it("olas del modo Pickeados: el plan se llama \"FRA 4 CHK\" y la ola sale con PEND", () => {
    const pend = [
      { origen: "grt" as const, nombres: ["FRA 4 CHK", "FRA 4 C/P CHK"], desde: "2026-12-30T10:39:13Z", hasta: "2026-12-30T10:39:36Z" },
      { origen: "grt" as const, nombres: ["TRANSP CQ PEND"], desde: "2026-12-30T10:39:13Z", hasta: "2026-12-30T10:39:36Z" },
    ];
    const f = "2026-12-30T10:39:20.000+00:00";
    for (const n of ["FRA 4 CHK PEND", "FRA 4 C/P CHK PEND", "FRA 4 CHK A PEND", "TRANSP CQ PEND"]) {
      expect(esDelTablero(ola(`129100-${n}`, f), pend), n).toBe(true);
    }
    expect(esDelTablero(ola("129100-FRA 3 CHK PEND", f), pend)).toBe(false);
    expect(esDelTablero(ola("129100-AW LUN PEND", f), pend)).toBe(false);
    expect(esDelTablero(ola("129100-FRA 4 CHK PEND", "2026-12-30T11:39:20.000+00:00"), pend)).toBe(false);
  });
  it("con cada nombre que arma nombreDeOla, el plan reconoce su ola", () => {
    const plan = { nombre: "GRUPO CON NOMBRE LARGO ".repeat(8).slice(0, 190), nombreCalPerf: "VIE 2 C/P CQ", pickeados: true };
    const e = [{ origen: "grt" as const, nombres: [plan.nombre, plan.nombreCalPerf], desde: "2026-12-30T10:39:13Z", hasta: "2026-12-30T10:39:36Z" }];
    for (const s of ["RESTO", "RESTO B", "CAL/PERF", "CAL/PERF A", "TODOS"]) {
      expect(esDelTablero(ola(`1-${nombreDeOla(plan, s)}`, "2026-12-30T10:39:20Z"), e), s).toBe(true);
    }
  });
  it("otro nombre, fuera de la ventana, AWADA o sin fecha → no", () => {
    expect(esDelTablero(ola("128488-BOLSAS PILAR ", "2026-12-21T13:28:39.000+00:00"), envios)).toBe(false);
    expect(esDelTablero(ola("128459-AW MARTES PRO", "2026-12-21T12:09:25.000+00:00"), envios)).toBe(false);
    expect(esDelTablero(ola("128300-RETIRA CQ", "2026-12-20T13:28:39.000+00:00"), envios)).toBe(false);
    expect(esDelTablero(ola("128482-RETIRA CQ", "2026-12-21T13:40:00.000+00:00"), envios)).toBe(false);
    expect(esDelTablero(ola("128482-RETIRA CQX", "2026-12-21T13:28:39.000+00:00"), envios)).toBe(false);
    expect(esDelTablero(ola("128482-RETIRA CQ", null), envios)).toBe(false);
  });
});
