import { describe, expect, it } from "vitest";

import { CerrarPlanBodySchema, GRUPOS_BOLSAS, SIN_GRUPO_CLIENTE, type LineaGrt } from "@/schemas/planificacion/grt";

import { agruparPorGrupoCliente, localesBolsas, nombreCortoLocal, nombreSugeridoBolsas } from "./grtBolsas";
import { claveLinea, emparejarConLineasVigentes, type LineaVigente } from "./grtReglas";

const CHEEKY = "11111111-1111-4111-8111-111111111111";
const AWADA = "22222222-2222-4222-8222-222222222222";

const linea = (p: Partial<LineaGrt>): LineaGrt => ({
  pedido: "300001",
  grupo: "PACKAGING",
  tienda: "1001",
  tipoOrden: "REP",
  marcaId: CHEEKY,
  seller: "CHEEKY",
  nombrePedido: "",
  tiendaNombre: "CABALLITO - CHEEK S.A.",
  grupoCliente: "LUNES",
  subola: "RESTO",
  uni: 100,
  uniPend: 100,
  fecha: "2026-12-28",
  dias: 0,
  pes: false,
  retira: false,
  pickeado: false,
  ...p,
});

describe("nombreCortoLocal", () => {
  it.each([
    ["1005", "CABALLITO - CHEEK S.A.", "CABALLITO"],
    ["1024", "PARQUE BROWN-CHEEK S.A.", "PARQUE BROWN"],
    ["2458", "CQ-SOLEIL PREMIUM OUTLET CHEEK S.A.", "CQ SOLEIL PREMIUM OUTLET"],
    ["7461", "AW-DOT BAIRES-CHEEK S.A.", "DOT BAIRES"],
    ["1630", "AZUL (VILLANUEVA JUAN IGNACIO)", "AZUL"],
    ["5001", "ET5-AZUL", "ET5 AZUL"],
    ["210001", "BENFI S.A. - MENDOZA CENTRO", "MENDOZA CENTRO"],
    ["210002", "AMA S.R.L. - CHK SALTA NUEVO NOA", "SALTA NUEVO NOA"],
    ["210003", "BENFI S.A. - CQ MENDOZA CENTRO", "CQ MENDOZA CENTRO"],
    ["1999", "SIN CLIENTE", "TIENDA 1999"],
    ["1999", "", "TIENDA 1999"],
  ])("%s %s → %s", (tienda, nombre, esperado) => expect(nombreCortoLocal(tienda, nombre)).toBe(esperado));
});

describe("nombreSugeridoBolsas", () => {
  it("Cheeky: BOLSAS + local; AWADA siempre empieza con AW", () => {
    expect(nombreSugeridoBolsas("1005", "CABALLITO - CHEEK S.A.", "CHEEKY")).toBe("BOLSAS CABALLITO");
    expect(nombreSugeridoBolsas("7461", "AW-DOT BAIRES-CHEEK S.A.", "AWADA")).toBe("AW BOLSAS DOT BAIRES");
  });
  it("nunca pasa de 60 caracteres", () => {
    expect(nombreSugeridoBolsas("1005", "X".repeat(90), "AWADA")).toHaveLength(60);
  });
});

describe("localesBolsas", () => {
  it("junta todos los pedidos y grupos de un local en una fila y deja afuera mercadería, pickeados y la otra marca", () => {
    const r = localesBolsas(
      [
        linea({}),
        linea({ pedido: "300002", grupo: "VIDRIERA", uniPend: 5 }),
        linea({ pedido: "300003", grupo: "INDUMENTARIA" }),
        linea({ pedido: "300004", pickeado: true }),
        linea({ pedido: "300005", tienda: "7461", marcaId: AWADA, seller: "AWADA" }),
        linea({ pedido: "300006", tienda: "1024" }),
      ],
      "otras",
      "REP",
    );
    expect(r.map((l) => [l.tienda, l.pedidos, l.unidades, l.lineas.length])).toEqual([
      ["1001", 2, 105, 2],
      ["1024", 1, 100, 1],
    ]);
  });
  it("B2B separa por modalidad", () => {
    const r = localesBolsas([linea({ tipoOrden: "B2B" }), linea({ tipoOrden: "B2B", pedido: "300002", retira: true })], "otras", "B2B");
    expect(r.map((l) => l.b2b)).toEqual([
      { esPes: false, retira: true },
      { esPes: false, retira: false },
    ]);
  });
});

describe("agruparPorGrupoCliente", () => {
  it("separa por grupo, sin grupo al final, y un local con dos grupos aparece una sola vez (en el de más unidades)", () => {
    const locales = localesBolsas(
      [
        linea({ grupoCliente: SIN_GRUPO_CLIENTE }),
        linea({ pedido: "300002", tienda: "1024", grupoCliente: "MARTES", uniPend: 10 }),
        linea({ pedido: "300003", tienda: "1024", grupoCliente: "JUEVES", uniPend: 90 }),
        linea({ pedido: "300004", tienda: "1005", grupoCliente: "MARTES", uniPend: 7 }),
      ],
      "otras",
      "REP",
    );
    expect(agruparPorGrupoCliente(locales).map((g) => [g.grupoCliente, g.locales.map((l) => l.tienda), g.unidades])).toEqual([
      ["JUEVES", ["1024"], 100],
      ["MARTES", ["1005"], 7],
      [SIN_GRUPO_CLIENTE, ["1001"], 100],
    ]);
    expect(locales.find((l) => l.tienda === "1024")?.gruposCliente).toEqual(["JUEVES", "MARTES"]);
  });
});

describe("cerrar un plan de Bolsas", () => {
  const cuerpo = (extra: object = {}) => ({
    nombre: "BOLSAS CABALLITO",
    nombreCalPerf: null,
    unaSolaOla: false,
    tipo: "REP",
    esPes: null,
    retira: null,
    marcaId: CHEEKY,
    sector: { id: 1, nombre: "N2_ALMACEN" },
    picker: { id: 2, ssoId: "AGUERRERO" },
    lineas: [
      { pedido: "300001", grupo: "PACKAGING", tienda: "1001" },
      { pedido: "300002", grupo: "VIDRIERA", tienda: "1001" },
    ],
    bolsas: true,
    ...extra,
  });
  const vigentes = (seller = "CHEEKY", marcaId = CHEEKY) =>
    new Map<string, LineaVigente>(
      [["300001", "PACKAGING", 5000], ["300002", "VIDRIERA", 10], ["300003", "INDUMENTARIA", 10]].map(([p, g, u]) => [
        claveLinea({ pedido: String(p), grupo: String(g), tienda: "1001" }),
        { tipoOrden: "REP", uniPend: Number(u), marcaId, seller, nombrePedido: null, fecha: "2026-12-28", retira: null, pickeado: false },
      ]),
    );

  it("una sola ola aunque pase de 3.000 unidades", () => {
    const r = emparejarConLineasVigentes(CerrarPlanBodySchema.parse(cuerpo()), vigentes());
    expect(r).toMatchObject({ ok: true, unidades: 5010, cantidadSubolas: 1, olas: null, subolas: [{ subola: "BOLSAS", lineas: 2, unidades: 5010 }] });
  });
  it("AWADA también va en una sola ola, sin cortar por unidades", () => {
    const r = emparejarConLineasVigentes(CerrarPlanBodySchema.parse(cuerpo({ marcaId: AWADA })), vigentes("AWADA", AWADA));
    expect(r).toMatchObject({ ok: true, cantidadSubolas: 1, olas: null });
  });
  it("no mezcla mercadería con bolsas, en ningún sentido", () => {
    const mercaderia = [{ pedido: "300003", grupo: "INDUMENTARIA", tienda: "1001" }];
    expect(emparejarConLineasVigentes(CerrarPlanBodySchema.parse(cuerpo({ lineas: mercaderia })), vigentes()).ok).toBe(false);
    expect(emparejarConLineasVigentes(CerrarPlanBodySchema.parse(cuerpo({ bolsas: false })), vigentes()).ok).toBe(false);
  });
  it("exige un solo local, sector y picker", () => {
    const dos = [...cuerpo().lineas, { pedido: "300009", grupo: GRUPOS_BOLSAS[0], tienda: "1024" }];
    expect(CerrarPlanBodySchema.safeParse(cuerpo({ lineas: dos })).success).toBe(false);
    expect(CerrarPlanBodySchema.safeParse(cuerpo({ picker: null })).success).toBe(false);
    expect(CerrarPlanBodySchema.safeParse(cuerpo({ sector: null })).success).toBe(false);
  });
});
