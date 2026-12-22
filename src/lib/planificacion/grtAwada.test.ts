// Port de applogistica/dashboard-logistico/tests/lib/planificarGrtAwada.test.ts (AWADA validado en producción), más
// el tope de 3.000 u. por ola del WMS y el cierre de planes AWADA contra la foto vigente.
import { describe, expect, it } from "vitest";

import { MAX_UNIDADES_POR_OLA, SIN_GRUPO_CLIENTE } from "@/schemas/planificacion/grt";

import {
  armarOlasAwada,
  cantidadOlas,
  claveTrozo,
  esMarcaAwada,
  nombreSugeridoAwada,
  resumenAwada,
  subolaAwada,
  unidadesPorLinea,
  verificarTrozos,
  type LineaParaOlas,
} from "./grtAwada";
import { claveLinea, emparejarConLineasVigentes, type LineaVigente } from "./grtReglas";

const l = (pedido: string, uniPend: number, o: Partial<LineaParaOlas> = {}): LineaParaOlas => ({ pedido, grupo: "REMERAS", tienda: "T-1", subola: "REMERAS", fecha: "2026-12-01", uniPend, ...o });
const armar = (lineas: LineaParaOlas[], n: number) => {
  const r = armarOlasAwada(lineas, n);
  if (!r.ok) throw new Error(r.error);
  return r.trozos;
};

describe("armarOlasAwada", () => {
  it("una línea de 150 con 30 por ola se parte en 5 olas de 30", () => {
    const t = armar([l("A", 150)], 30);
    expect(t.map((x) => [x.ola, x.unidades])).toEqual([[1, 30], [2, 30], [3, 30], [4, 30], [5, 30]]);
  });

  it("las olas se completan con las líneas siguientes y la última queda corta", () => {
    const t = armar([l("A", 20, { fecha: "2026-12-01" }), l("B", 25, { fecha: "2026-12-02", tienda: "T-2" }), l("C", 10, { fecha: "2026-12-03" })], 30);
    expect(t.map((x) => `${x.pedido}${x.ola}:${x.unidades}`)).toEqual(["A1:20", "B1:10", "B2:15", "C2:10"]);
    expect(cantidadOlas(t)).toBe(2);
    const r = resumenAwada(t);
    expect(r.grupos[0]).toMatchObject({ olas: 2, unidades: 55, unidadesUltima: 25, partidas: 1, lineas: 3 });
  });

  it("una línea de 1 unidad, una línea justa en N y una más grande que N", () => {
    expect(armar([l("A", 1)], 30)).toEqual([{ pedido: "A", grupo: "REMERAS", tienda: "T-1", subola: "REMERAS", ola: 1, unidades: 1 }]);
    expect(armar([l("A", 30), l("B", 30, { fecha: "2026-12-02" })], 30).map((x) => x.ola)).toEqual([1, 2]);
    expect(armar([l("A", 31)], 30).map((x) => x.unidades)).toEqual([30, 1]);
    expect(armar([l("A", 5)], 1).length).toBe(5);
  });

  it("los trozos de cada línea suman exactamente su uniPend y ninguna ola pasa de N", () => {
    const lineas = [l("A", 150), l("B", 7, { fecha: "2026-12-02" }), l("C", 33, { fecha: "2026-12-03", tienda: "T-2" }), l("D", 1, { fecha: "2026-12-03", grupo: "BUZOS", subola: "BUZOS" })];
    for (const n of [1, 2, 7, 30, 31, 190, 1000]) {
      const t = armar(lineas, n);
      const sumas = unidadesPorLinea(t);
      for (const x of lineas) expect(sumas.get(claveTrozo(x))).toBe(x.uniPend);
      const porOla = new Map<string, number>();
      for (const x of t) porOla.set(`${x.subola}|${x.ola}`, (porOla.get(`${x.subola}|${x.ola}`) ?? 0) + x.unidades);
      expect(Math.max(...porOla.values())).toBeLessThanOrEqual(n);
      // Olas por grupo = ceil(unidades del grupo / N).
      const rem = lineas.filter((x) => x.subola === "REMERAS").reduce((s, x) => s + x.uniPend, 0);
      expect(resumenAwada(t).grupos.find((g) => g.subola === "REMERAS")?.olas).toBe(Math.ceil(rem / n));
    }
  });

  it("FIFO: primero el pedido más viejo, después el número de pedido; sin fecha al final; no importa el orden de entrada", () => {
    const a = l("B", 10, { fecha: "2026-12-01" });
    const b = l("A", 10, { fecha: "2026-12-01", tienda: "T-2" });
    const c = l("Z", 10, { fecha: "2026-11-30", tienda: "T-3" });
    const d = l("0", 10, { fecha: null, tienda: "T-4" });
    const esperado = ["Z", "A", "B", "0"];
    expect(armar([a, b, c, d], 10).map((x) => x.pedido)).toEqual(esperado);
    expect(armar([d, c, b, a], 10).map((x) => x.pedido)).toEqual(esperado);
  });

  it("las olas se arman por subola: CAL/PERF junta SHOES y accesorios de cosmética, aparte del resto", () => {
    const t = armar([l("A", 20, { grupo: "SHOES", subola: "CAL/PERF" }), l("B", 20, { grupo: "ACCESORIOS", subola: "CAL/PERF", tienda: "T-2" }), l("C", 20, { grupo: "BUZOS", subola: "BUZOS" })], 30);
    const r = resumenAwada(t);
    expect(r.grupos.map((g) => [g.subola, g.olas, g.unidades])).toEqual([["BUZOS", 1, 20], ["CAL/PERF", 2, 40]]);
    expect(r.olas).toBe(3);
  });

  it("plan vacío: sin trozos ni olas", () => {
    expect(armar([], 30)).toEqual([]);
    expect(resumenAwada([])).toEqual({ grupos: [], olas: 0, partidas: 0, unidades: 0, lineas: 0 });
  });

  it("rechaza unidades por ola inválidas y líneas sin unidades", () => {
    for (const n of [0, -5, 1.5, NaN, Infinity, MAX_UNIDADES_POR_OLA + 1, "30" as unknown as number, null as unknown as number]) {
      expect(armarOlasAwada([l("A", 10)], n).ok, String(n)).toBe(false);
    }
    expect(armarOlasAwada([l("A", 0)], 30).ok).toBe(false);
    expect(armarOlasAwada([l("A", NaN)], 30).ok).toBe(false);
    expect(armarOlasAwada([l("A", 2.5)], 30).ok).toBe(false);
  });
});

describe("armarOlasAwada unificado", () => {
  const grupos = [
    l("A", 200, { grupo: "LUNES", subola: "LUNES", tienda: "T-1" }),
    l("B", 130, { grupo: "MARTES", subola: "MARTES", tienda: "T-2" }),
    l("C", 85, { grupo: "MIERCOLES", subola: "MIERCOLES", tienda: "T-3" }),
    l("D", 45, { grupo: "JUEVES", subola: "JUEVES", tienda: "T-4" }),
  ];
  const porOla = (unificar: boolean) => {
    const r = armarOlasAwada(grupos, 100, unificar);
    if (!r.ok) throw new Error(r.error);
    return r.trozos;
  };

  it("por grupo da 6 olas y unificado 5, con las mismas unidades", () => {
    expect(cantidadOlas(porOla(false))).toBe(6);
    const u = porOla(true);
    expect(cantidadOlas(u)).toBe(5);
    expect(u.reduce((s, t) => s + t.unidades, 0)).toBe(460);
  });

  it("llena cada ola hasta N, mezcla grupos y solo la última queda corta", () => {
    const u = porOla(true);
    const sumas = new Map<number, number>();
    for (const t of u) sumas.set(t.ola, (sumas.get(t.ola) ?? 0) + t.unidades);
    expect([...sumas.values()]).toEqual([100, 100, 100, 100, 60]);
    expect(new Set(u.map((t) => t.subola))).toEqual(new Set(["TODOS LOS GRUPOS"]));
    expect(new Set(u.filter((t) => t.ola === 1).map((t) => t.grupo)).size).toBe(2);
  });

  it("los trozos unificados cubren exacto las unidades de cada línea", () => {
    const vigentes = new Map(grupos.map((g) => [claveTrozo(g), g.uniPend]));
    expect(verificarTrozos(porOla(true), vigentes)).toBeNull();
  });

  it("sin el flag se comporta como antes", () => {
    expect(armarOlasAwada(grupos, 100)).toEqual(armarOlasAwada(grupos, 100, false));
  });
});

describe("verificarTrozos y normalizarTrozos", () => {
  const trozos = armar([l("A", 40)], 30);
  const clave = claveTrozo(trozos[0]);

  it("exige que los trozos sumen exactamente las unidades pendientes de cada línea", () => {
    expect(verificarTrozos(trozos, new Map([[clave, 40]]))).toBeNull();
    expect(verificarTrozos(trozos, new Map([[clave, 39]]))).toMatch(/39 u\. pendientes y el plan reparte 40/);
    expect(verificarTrozos(trozos, new Map([[clave, 41]]))).toMatch(/41/);
    expect(verificarTrozos(trozos, new Map())).toMatch(/ya no figura pendiente/);
    expect(verificarTrozos(trozos, new Map([[clave, 40], ["otra\u0001G\u0001T", 5]]))).toMatch(/no tiene trozos/);
  });
});

describe("nombreSugeridoAwada", () => {
  it("AW <DÍA> PRO para los grupos de un día", () => {
    expect(nombreSugeridoAwada(["Martes Propios"])).toBe("AW MARTES PRO");
    expect(nombreSugeridoAwada(["Miercoles Propios"])).toBe("AW MIERCOLES PRO");
    expect(nombreSugeridoAwada(["Miércoles Propios"])).toBe("AW MIERCOLES PRO");
    expect(nombreSugeridoAwada(["Lunes Propios", "Lunes Propios"])).toBe("AW LUNES PRO");
  });

  it("grupos que no son de un día: conservan número y solo los propios llevan PRO", () => {
    expect(nombreSugeridoAwada(["Viernes Propios 2"])).toBe("AW VIERNES 2 PRO");
    expect(nombreSugeridoAwada(["Franquicias 3"])).toBe("AW FRANQUICIAS 3");
    expect(nombreSugeridoAwada([SIN_GRUPO_CLIENTE])).toBe("AW SIN GRUPO");
    expect(nombreSugeridoAwada(["Martes Propios", "Jueves Propios"])).toBe("AW JUEVES+MARTES PRO");
    expect(nombreSugeridoAwada(["Martes Propios", "Franquicias"])).toBe("AW FRANQUICIAS+MARTES");
    expect(nombreSugeridoAwada([])).toBe("AW S/G");
  });

  it("esMarcaAwada ignora mayúsculas y espacios", () => {
    expect(esMarcaAwada(" awada ")).toBe(true);
    for (const m of ["CHEEKY", "AWADA2", "", null, undefined]) expect(esMarcaAwada(m)).toBe(false);
  });
});


describe("AWADA en el tablero", () => {
  it("subolas: ACC NEW junta accesorios, perfumes y deco; calzado queda como su grupo", () => {
    expect(["ACCESORIOS", "perfumes", "PERFUME", "DECO", "SHOES", "REMERAS"].map(subolaAwada)).toEqual(["ACC NEW", "ACC NEW", "ACC NEW", "ACC NEW", "SHOES", "REMERAS"]);
  });

  it("las unidades por ola no pasan del límite del WMS (3.000)", () => {
    expect(MAX_UNIDADES_POR_OLA).toBe(3000);
    expect(armarOlasAwada([l("A", 10)], 3000).ok).toBe(true);
    expect(armarOlasAwada([l("A", 10)], 3001).ok).toBe(false);
  });

  const AWADA = "11111111-1111-4111-8111-111111111111";
  const CHEEKY = "22222222-2222-4222-8222-222222222222";
  const v = (o: Partial<LineaVigente>): LineaVigente => ({ tipoOrden: "REP", uniPend: 10, marcaId: AWADA, seller: "AWADA", nombrePedido: "AWA", fecha: "2026-12-10", retira: null, ...o });
  const vigentes = new Map<string, LineaVigente>([
    [claveLinea({ pedido: "P1", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 40 })],
    [claveLinea({ pedido: "P1", grupo: "PERFUMES", tienda: "1" }), v({ uniPend: 5 })],
    [claveLinea({ pedido: "P2", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 3, marcaId: CHEEKY, seller: "CHEEKY" })],
  ]);
  const plan = (lineas: { pedido: string; grupo: string; tienda: string }[], awada: { unidadesPorOla: number; unificar: boolean } | null) => ({
    nombre: "AW MARTES PRO",
    nombreCalPerf: null,
    unaSolaOla: false,
    tipo: "REP" as const,
    esPes: null,
    retira: null,
    marcaId: AWADA,
    lineas,
    awada,
  });

  it("cerrar un plan AWADA guarda los trozos, las olas por grupo y el total de olas", () => {
    const r = emparejarConLineasVigentes(
      plan([{ pedido: "P1", grupo: "REMERAS", tienda: "1" }, { pedido: "P1", grupo: "PERFUMES", tienda: "1" }], { unidadesPorOla: 30, unificar: false }),
      vigentes,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.lineas.map((x) => x.subola)).toEqual(["REMERAS", "ACC NEW"]);
    expect(r.olas?.map((t) => `${t.subola}/${t.ola}:${t.unidades}`)).toEqual(["ACC NEW/1:5", "REMERAS/1:30", "REMERAS/2:10"]);
    expect(r.cantidadSubolas).toBe(3);
    expect(r.subolas).toEqual([
      { subola: "ACC NEW", lineas: 1, unidades: 5, olas: 1 },
      { subola: "REMERAS", lineas: 1, unidades: 40, olas: 2 },
    ]);
    expect(r.unidades).toBe(45);
  });

  it("modo Pickeados: un plan es todo pickeado o todo pendiente", () => {
    const conPick = new Map<string, LineaVigente>([
      [claveLinea({ pedido: "P3", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 13, pickeado: true })],
      [claveLinea({ pedido: "P1", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 40 })],
    ]);
    const pick = { pedido: "P3", grupo: "REMERAS", tienda: "1" };
    const pend = { pedido: "P1", grupo: "REMERAS", tienda: "1" };
    const ok = emparejarConLineasVigentes(plan([pick], { unidadesPorOla: 10, unificar: false, pickeados: true } as never), conPick);
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.unidades).toBe(13);
    expect(ok.olas?.map((t) => t.unidades)).toEqual([10, 3]);
    expect(emparejarConLineasVigentes(plan([pick, pend], { unidadesPorOla: 10, unificar: false, pickeados: true } as never), conPick).ok).toBe(false);
    expect(emparejarConLineasVigentes(plan([pick], { unidadesPorOla: 10, unificar: false }), conPick)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Pickeados/),
    });
  });

  it("modo Pickeados en otras marcas: el plan normal también puede ser de líneas pickeadas, sin mezclar", () => {
    const vig = new Map<string, LineaVigente>([
      [claveLinea({ pedido: "C1", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 2, marcaId: CHEEKY, seller: "CHEEKY", pickeado: true })],
      [claveLinea({ pedido: "C2", grupo: "REMERAS", tienda: "1" }), v({ uniPend: 5, marcaId: CHEEKY, seller: "CHEEKY" })],
    ]);
    const base = { ...plan([{ pedido: "C1", grupo: "REMERAS", tienda: "1" }], null), marcaId: CHEEKY };
    const ok = emparejarConLineasVigentes({ ...base, pickeados: true }, vig);
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.unidades).toBe(2);
    expect(emparejarConLineasVigentes(base, vig)).toMatchObject({ ok: false, error: expect.stringMatching(/Pickeados/) });
    const mezcla = { ...base, pickeados: true, lineas: [...base.lineas, { pedido: "C2", grupo: "REMERAS", tienda: "1" }] };
    expect(emparejarConLineasVigentes(mezcla, vig).ok).toBe(false);
  });

  it("AWADA y las otras marcas no se mezclan", () => {
    const conOtra = emparejarConLineasVigentes(plan([{ pedido: "P2", grupo: "REMERAS", tienda: "1" }], { unidadesPorOla: 30, unificar: false }), vigentes);
    expect(conOtra.ok).toBe(false);
    const awadaSinModo = emparejarConLineasVigentes(plan([{ pedido: "P1", grupo: "REMERAS", tienda: "1" }], null), vigentes);
    expect(awadaSinModo).toMatchObject({ ok: false, error: expect.stringMatching(/modo AWADA/) });
  });
});
