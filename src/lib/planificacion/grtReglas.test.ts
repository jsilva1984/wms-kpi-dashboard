import { describe, expect, it } from "vitest";

import { SIN_GRUPO_CLIENTE, type ClaveLinea, type LineaGrt } from "@/schemas/planificacion/grt";

import {
  abreviaturaGrupoCliente,
  abreviaturaMarca,
  armarArbol,
  claveLinea,
  compararTiendas,
  conPend,
  dividirEnTandas,
  emparejarConLineasVigentes,
  esGrupoPlanificable,
  esMarcaAwada,
  esPedidoCos,
  esPedidoPes,
  gruposDeMercaderia,
  marcasDisponibles,
  nombreDeOla,
  nombreDeTanda,
  nombresSugeridosDePlan,
  olasDelPlan,
  pasaFiltroGrupos,
  resumenPlan,
  subolaDeLinea,
  type LineaVigente,
} from "./grtReglas";

const CHEEKY = "11111111-1111-4111-8111-111111111111";
const AWADA = "22222222-2222-4222-8222-222222222222";
const FLY = "33333333-3333-4333-8333-333333333333";

describe("grupos, pedidos y marcas", () => {
  it("claveLinea une pedido, grupo y tienda con un separador que no aparece en los datos", () => {
    expect(claveLinea({ pedido: "P1", grupo: "G", tienda: "T" })).toBe("P1\u0001G\u0001T");
  });

  it("VIDRIERA, MATERIALES EMPAQUE, PACKAGING y PROMOCION no se planifican, en cualquier combinación de mayúsculas", () => {
    for (const grupo of ["VIDRIERA", "MATERIALES EMPAQUE", "PACKAGING", "PROMOCION", " packaging ", "Materiales Empaque", "vidriera"]) {
      expect(esGrupoPlanificable(grupo), grupo).toBe(false);
    }
    for (const grupo of ["ACCESORIOS", "SHOES", "BUZOS", "EMPAQUE", "DECO", null, undefined]) {
      expect(esGrupoPlanificable(grupo), String(grupo)).toBe(true);
    }
  });

  it("esMarcaAwada: AWADA sin importar espacios ni mayúsculas", () => {
    for (const s of ["AWADA", " awada ", "Awada"]) expect(esMarcaAwada(s), s).toBe(true);
    for (const s of ["CHEEKY", "AWADA2", "", null, undefined]) expect(esMarcaAwada(s), String(s)).toBe(false);
  });

  it("esPedidoPes: PES seguido solo de números", () => {
    expect(esPedidoPes("PES12345")).toBe(true);
    expect(esPedidoPes(" pes7 ")).toBe(true);
    for (const no of ["PES", "PESX1", "WMS123", "PEN55", "", null, undefined, "XPES1"]) expect(esPedidoPes(no), String(no)).toBe(false);
  });
});

describe("CAL/PERF: calzado y accesorios de cosmética", () => {
  it("COS cuenta solo como palabra suelta del nombre del pedido", () => {
    for (const nombre of [
      "02-10 - 211283 CHK COS - 247459",
      "04-10 -7- CQQ-PRO-COS - 247483",
      "05-10 -JUE LOC FRA 5-10-CHK-FRA-COS - 247957",
      "06-10 -ATEMPORAL- CHK-FRA-COS - 248038",
      "cos",
      "(COS)",
    ]) {
      expect(esPedidoCos(nombre), nombre).toBe(true);
    }
    for (const nombre of ["05-10 - 2228-1 - 2228 CQ-DISTRITO ARCOS - CHEEK SA", "COSTA", "COS2", "COSMETICA", "", null, undefined]) {
      expect(esPedidoCos(nombre), String(nombre)).toBe(false);
    }
  });

  it("SHOES y los ACCESORIOS de pedidos con COS van juntos como CAL/PERF; el resto va por su grupo", () => {
    expect(subolaDeLinea("SHOES", "01-10 - 1017-1 - 1017 LOMAS CENTER")).toBe("CAL/PERF");
    expect(subolaDeLinea(" shoes ", null)).toBe("CAL/PERF");
    expect(subolaDeLinea("ACCESORIOS", "05-10 -LUN LOC PRO 5-10-CHK-PRO-COS - 247733")).toBe("CAL/PERF");
    expect(subolaDeLinea("accesorios", "02-10 - 211283 CHK COS - 247459")).toBe("CAL/PERF");
    // Accesorios de un pedido común no son cosmética.
    expect(subolaDeLinea("ACCESORIOS", "05-10 -LUN LOC PRO 5-10-CHK-PRO - 247733")).toBe("ACCESORIOS");
    // Otro grupo en un pedido COS no cambia.
    expect(subolaDeLinea("BUZOS", "05-10 -LUN LOC PRO 5-10-CHK-PRO-COS - 247733")).toBe("BUZOS");
    expect(subolaDeLinea("REMERAS", null)).toBe("REMERAS");
    expect(subolaDeLinea(" DECO ", null)).toBe("DECO");
  });
});

describe("nombres por defecto de las olas", () => {
  it("abrevia los grupos de clientes de Despacho: días y franquicias, con su número", () => {
    const casos: [string, string][] = [
      ["Lunes Propios", "LUN"],
      ["Martes Propios", "MAR"],
      ["Miercoles Propios", "MIE"],
      ["Miércoles Propios", "MIE"],
      ["Jueves Propios", "JUE"],
      ["Viernes Propios 1", "VIE 1"],
      ["Viernes Propios 2", "VIE 2"],
      ["Franquicias 1", "FRA 1"],
      ["Franquicias 3", "FRA 3"],
      ["franquicias 4", "FRA 4"],
      [SIN_GRUPO_CLIENTE, "S/G"],
      ["Outlet", "OUTLET"],
      ["Un grupo con un nombre bastante largo", "UN GRUPO CON"],
    ];
    for (const [grupo, esperado] of casos) expect(abreviaturaGrupoCliente(grupo), grupo).toBe(esperado);
    expect(abreviaturaGrupoCliente("Viernes Propios")).toBe("VIE");
    expect(abreviaturaGrupoCliente("Franquicias")).toBe("FRA");
  });

  it("abrevia la marca: CHEEKY es CHK y CQQTQ (Como Quieres) es CQ", () => {
    expect(abreviaturaMarca("CHEEKY")).toBe("CHK");
    expect(abreviaturaMarca(" cqqtq ")).toBe("CQ");
    expect(abreviaturaMarca("AWADA")).toBe("AWA");
    expect(abreviaturaMarca("FLY")).toBe("FLY");
    expect(abreviaturaMarca("Otra Marca")).toBe("OTR");
    expect(abreviaturaMarca("")).toBe("S/M");
  });

  it("el plan se llama '<grupo> <marca>' y la ola de CAL/PERF lleva C/P en el medio", () => {
    expect(nombresSugeridosDePlan(["Miercoles Propios", "Miercoles Propios"], "CHEEKY", null)).toEqual({ nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK" });
    expect(nombresSugeridosDePlan(["Viernes Propios 2"], "CQQTQ", null)).toEqual({ nombre: "VIE 2 CQ", nombreCalPerf: "VIE 2 C/P CQ" });
    expect(nombresSugeridosDePlan(["Franquicias 3"], "CHEEKY", null)).toEqual({ nombre: "FRA 3 CHK", nombreCalPerf: "FRA 3 C/P CHK" });
  });

  it("si el plan junta varios grupos de clientes van todos, sin repetir y en orden", () => {
    expect(nombresSugeridosDePlan(["Jueves Propios", "Miercoles Propios", "Jueves Propios"], "CHEEKY", null).nombre).toBe("JUE+MIE CHK");
    expect(nombresSugeridosDePlan([], "CHEEKY", null).nombre).toBe("S/G CHK");
  });

  it("B2B: PES RETIRA CQ, PES TRANSP CQ y RETIRA/TRANSP CHK para el resto", () => {
    expect(nombresSugeridosDePlan([], "CQQTQ", { esPes: true, retira: true })).toEqual({ nombre: "PES RETIRA CQ", nombreCalPerf: "PES RETIRA C/P CQ" });
    expect(nombresSugeridosDePlan([], "CQQTQ", { esPes: true, retira: false }).nombre).toBe("PES TRANSP CQ");
    expect(nombresSugeridosDePlan(["Lunes Propios"], "CHEEKY", { esPes: false, retira: true }).nombre).toBe("RETIRA CHK");
    expect(nombresSugeridosDePlan([], "CHEEKY", { esPes: false, retira: false }).nombre).toBe("TRANSP CHK");
  });

  it("cada ola se manda con su nombre: la de CAL/PERF con el suyo, las demás con el del plan", () => {
    const plan = { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK" };
    expect(nombreDeOla(plan, "CAL/PERF")).toBe("MIE C/P CHK");
    expect(nombreDeOla(plan, "BUZOS")).toBe("MIE CHK");
    expect(nombreDeOla(plan, "ACCESORIOS")).toBe("MIE CHK");
    expect(nombreDeOla({ nombre: "MIE CHK", nombreCalPerf: null }, "CAL/PERF")).toBe("MIE CHK");
  });
});

describe("armarArbol, marcasDisponibles, gruposDeMercaderia y resumenPlan", () => {
  const l = (o: Partial<LineaGrt>): LineaGrt => ({
    pedido: "P1",
    grupo: "REMERAS",
    subola: "REMERAS",
    tienda: "T-1",
    tiendaNombre: "TIENDA UNO",
    grupoCliente: "Franquicias 1",
    tipoOrden: "REP",
    nombrePedido: "",
    seller: "CHEEKY",
    marcaId: CHEEKY,
    fecha: "2026-10-26",
    dias: 3,
    uni: 10,
    uniPend: 6,
    pes: false,
    retira: false,
    pickeado: false,
    ...o,
  });

  it("agrupa por grupo de clientes y tienda, solo de la marca y el tipo pedidos y sin lo que está en el plan", () => {
    const lineas = [
      l({}),
      l({ grupo: "BUZOS", subola: "BUZOS", uniPend: 4 }),
      l({ pedido: "P2", tienda: "T-2", tiendaNombre: "ALFA", grupoCliente: "Franquicias 1" }),
      l({ pedido: "P3", tipoOrden: "B2B" }),
      l({ pedido: "P4", grupoCliente: SIN_GRUPO_CLIENTE }),
      l({ pedido: "P5", grupoCliente: "Propios" }),
      l({ pedido: "P6", seller: "AWADA", marcaId: AWADA }),
      l({ pedido: "P7", grupoCliente: "Alfa Grupo" }),
    ];
    const enPlan = new Set([claveLinea({ pedido: "P5", grupo: "REMERAS", tienda: "T-1" })]);
    const arbol = armarArbol(lineas, "REP", CHEEKY, enPlan, null);
    // Orden alfabético de grupos de clientes, SIN_GRUPO_CLIENTE al final.
    expect(arbol.map((g) => g.grupoCliente)).toEqual(["Alfa Grupo", "Franquicias 1", SIN_GRUPO_CLIENTE]);
    const franq = arbol[1];
    expect(franq.tiendas.map((t) => t.nombre)).toEqual(["ALFA", "TIENDA UNO"]);
    expect(franq.tiendas.map((t) => t.tienda)).toEqual(["T-2", "T-1"]);
    expect(franq).toMatchObject({ lineas: 3, uniPend: 16 });
    const pedidos = arbol.flatMap((g) => g.tiendas.flatMap((t) => t.lineas.map((x) => x.pedido)));
    expect(pedidos).not.toContain("P3"); // otro tipo
    expect(pedidos).not.toContain("P6"); // otra marca
    expect(pedidos).not.toContain("P5"); // ya en el plan
  });

  it("ordena las líneas de la más vieja a la más nueva y deja las sin fecha al final", () => {
    const arbol = armarArbol([l({ pedido: "B", fecha: null }), l({ pedido: "A", fecha: "2026-10-28" }), l({ pedido: "C", fecha: "2026-10-20" })], "REP", CHEEKY, new Set(), null);
    expect(arbol[0].tiendas[0].lineas.map((x) => x.pedido)).toEqual(["C", "A", "B"]);
  });

  it("sin líneas del tipo o la marca no hay árbol; AWADA nunca arma árbol", () => {
    expect(armarArbol([l({ tipoOrden: "B2B" })], "REP", CHEEKY, new Set(), null)).toEqual([]);
    expect(armarArbol([l({})], "REP", AWADA, new Set(), null)).toEqual([]);
    expect(armarArbol([l({ seller: "AWADA", marcaId: AWADA })], "REP", AWADA, new Set(), null)).toEqual([]);
    expect(armarArbol([], "REP", CHEEKY, new Set(), null)).toEqual([]);
  });

  it("en B2B el árbol solo lleva la modalidad elegida", () => {
    const lineas = [
      l({ pedido: "PES1", tipoOrden: "B2B", pes: true, retira: true }),
      l({ pedido: "W1", tipoOrden: "B2B", pes: false, retira: true }),
      l({ pedido: "W2", tipoOrden: "B2B", pes: false, retira: false }),
    ];
    const pedidos = (b2b: { esPes: boolean; retira: boolean }) =>
      armarArbol(lineas, "B2B", CHEEKY, new Set(), b2b).flatMap((g) => g.tiendas.flatMap((t) => t.lineas.map((x) => x.pedido)));
    expect(pedidos({ esPes: true, retira: true })).toEqual(["PES1"]);
    expect(pedidos({ esPes: false, retira: true })).toEqual(["W1"]);
    expect(pedidos({ esPes: false, retira: false })).toEqual(["W2"]);
  });

  it("marcasDisponibles agrupa por marcaId, excluye AWADA y ordena de la que más líneas tiene a la que menos", () => {
    const lineas = [
      l({}),
      l({ pedido: "P2" }),
      l({ pedido: "P3", seller: "AWADA", marcaId: AWADA }),
      l({ pedido: "P4", seller: "FLY", marcaId: FLY, tipoOrden: "B2B" }),
      l({ pedido: "P5", seller: "FLY", marcaId: FLY }),
    ];
    expect(marcasDisponibles(lineas, "REP", null)).toEqual([
      { seller: "CHEEKY", marcaId: CHEEKY, lineas: 2 },
      { seller: "FLY", marcaId: FLY, lineas: 1 },
    ]);
    expect(marcasDisponibles(lineas, "B2B", null)).toEqual([{ seller: "FLY", marcaId: FLY, lineas: 1 }]);
    expect(marcasDisponibles([], "REP", null)).toEqual([]);
  });

  it("marcasDisponibles en B2B cuenta solo la modalidad pedida y desempata por seller", () => {
    const lineas = [
      l({ tipoOrden: "B2B", seller: "FLY", marcaId: FLY, retira: true }),
      l({ pedido: "P2", tipoOrden: "B2B", retira: true }),
      l({ pedido: "P3", tipoOrden: "B2B", retira: false }),
    ];
    expect(marcasDisponibles(lineas, "B2B", { esPes: false, retira: true })).toEqual([
      { seller: "CHEEKY", marcaId: CHEEKY, lineas: 1 },
      { seller: "FLY", marcaId: FLY, lineas: 1 },
    ]);
  });

  it("gruposDeMercaderia lista los grupos de Otros del tipo, sin CAL/PERF ni lo que ya está en el plan", () => {
    const lineas = [
      l({}),
      l({ pedido: "P2" }),
      l({ pedido: "P3", grupo: "BUZOS", subola: "BUZOS" }),
      l({ pedido: "P4", grupo: "SHOES", subola: "CAL/PERF" }),
      l({ pedido: "P5", tipoOrden: "B2B", grupo: "PANTALONES", subola: "PANTALONES" }),
      l({ pedido: "P6", grupo: "BUZOS", subola: "BUZOS" }),
      l({ pedido: "P7", grupo: "BUZOS", subola: "BUZOS" }),
      l({ pedido: "P8", grupo: "DECO", subola: "DECO", seller: "AWADA", marcaId: AWADA }),
    ];
    const enPlan = new Set([claveLinea({ pedido: "P7", grupo: "BUZOS", tienda: "T-1" })]);
    expect(gruposDeMercaderia(lineas, "REP", null, enPlan)).toEqual([
      { grupo: "BUZOS", lineas: 2 },
      { grupo: "REMERAS", lineas: 2 },
    ]);
    expect(gruposDeMercaderia(lineas, "B2B", null, new Set())).toEqual([{ grupo: "PANTALONES", lineas: 1 }]);
    expect(gruposDeMercaderia([], "REP", null, new Set())).toEqual([]);
  });

  it("gruposDeMercaderia en B2B cuenta solo la modalidad pedida (PES o no, Retira o Transporte)", () => {
    const lineas = [
      l({ tipoOrden: "B2B", pes: false, retira: true }),
      l({ pedido: "P2", tipoOrden: "B2B", pes: false, retira: false }),
      l({ pedido: "P3", tipoOrden: "B2B", pes: true, retira: true, grupo: "BUZOS", subola: "BUZOS" }),
    ];
    expect(gruposDeMercaderia(lineas, "B2B", { esPes: false, retira: true }, new Set())).toEqual([{ grupo: "REMERAS", lineas: 1 }]);
    expect(gruposDeMercaderia(lineas, "B2B", { esPes: true, retira: true }, new Set())).toEqual([{ grupo: "BUZOS", lineas: 1 }]);
  });

  it("pasaFiltroGrupos: sin grupos pasan todas, con grupos solo esos y CAL/PERF siempre pasa", () => {
    const remera = l({});
    const buzo = l({ grupo: "BUZOS", subola: "BUZOS" });
    const calzado = l({ grupo: "SHOES", subola: "CAL/PERF" });
    expect([remera, buzo, calzado].every((x) => pasaFiltroGrupos(x, new Set()))).toBe(true);
    expect(pasaFiltroGrupos(remera, new Set(["REMERAS"]))).toBe(true);
    expect(pasaFiltroGrupos(buzo, new Set(["REMERAS"]))).toBe(false);
    expect(pasaFiltroGrupos(calzado, new Set(["REMERAS"]))).toBe(true);
  });

  it("filtrar por grupo y armar el árbol deja solo las unidades de ese grupo en cada tienda", () => {
    const lineas = [
      l({ uniPend: 100 }),
      l({ pedido: "P2", grupo: "BUZOS", subola: "BUZOS", uniPend: 7 }),
      l({ pedido: "P3", tienda: "T-2", tiendaNombre: "ALFA", uniPend: 50 }),
    ];
    const visibles = lineas.filter((x) => pasaFiltroGrupos(x, new Set(["REMERAS"])));
    const arbol = armarArbol(visibles, "REP", CHEEKY, new Set(), null);
    expect(arbol[0].tiendas.map((t) => [t.nombre, t.uniPend])).toEqual([["ALFA", 50], ["TIENDA UNO", 100]]);
    expect(arbol[0].uniPend).toBe(150);
  });

  it("resumenPlan cuenta tiendas, líneas, unidades y las olas del WMS (una por subola)", () => {
    const r = resumenPlan([
      l({ subola: "BUZOS", uniPend: 4 }),
      l({ subola: "BUZOS", tienda: "T-2", uniPend: 2 }),
      l({ subola: "CAL/PERF", grupo: "SHOES", uniPend: 5 }),
      l({ subola: "CAL/PERF", grupo: "ACCESORIOS", tienda: "T-3", uniPend: 1 }),
    ]);
    expect(r).toMatchObject({ lineas: 4, tiendas: 3, unidades: 12 });
    expect(r.subolas).toEqual([
      { subola: "BUZOS", lineas: 2, unidades: 6 },
      { subola: "CAL/PERF", lineas: 2, unidades: 6 },
    ]);
  });
});

describe("emparejarConLineasVigentes", () => {
  const vigente = (o: Partial<LineaVigente> = {}): LineaVigente => ({
    tipoOrden: "REP",
    uniPend: 6,
    marcaId: CHEEKY,
    seller: "CHEEKY",
    nombrePedido: "26-10 - REP - P1",
    fecha: "2026-10-26",
    retira: false,
    ...o,
  });
  const vigentes = new Map<string, LineaVigente>([
    [claveLinea({ pedido: "P1", grupo: "REMERAS", tienda: "T-1" }), vigente()],
    [claveLinea({ pedido: "P1", grupo: "REMERAS", tienda: "T-2" }), vigente({ uniPend: 4 })],
    [claveLinea({ pedido: "P1", grupo: "SHOES", tienda: "T-1" }), vigente({ uniPend: 2 })],
    [claveLinea({ pedido: "P2", grupo: "ACCESORIOS", tienda: "T-1" }), vigente({ uniPend: 3, nombrePedido: "05-10 - CHK-FRA-COS - 247957" })],
    [claveLinea({ pedido: "P3", grupo: "REMERAS", tienda: "T-1" }), vigente({ tipoOrden: "B2B" })],
    [claveLinea({ pedido: "P4", grupo: "REMERAS", tienda: "T-1" }), vigente({ marcaId: AWADA, seller: "AWADA" })],
    [claveLinea({ pedido: "PES1", grupo: "REMERAS", tienda: "T-1" }), vigente({ tipoOrden: "B2B", retira: true })],
    [claveLinea({ pedido: "W1", grupo: "REMERAS", tienda: "T-1" }), vigente({ tipoOrden: "B2B", retira: null })],
  ]);
  type Plan = Parameters<typeof emparejarConLineasVigentes>[0];
  const plan = (lineas: ClaveLinea[], o: Partial<Plan> = {}): Plan => ({
    nombre: "Plan",
    nombreCalPerf: null,
    unaSolaOla: false,
    tipo: "REP",
    esPes: null,
    retira: null,
    marcaId: CHEEKY,
    lineas,
    ...o,
  });

  it("suma las unidades, mezcla tiendas y grupos, y le pone a cada línea su subola", () => {
    const r = emparejarConLineasVigentes(
      plan([
        { pedido: "P1", grupo: "REMERAS", tienda: "T-1" },
        { pedido: "P1", grupo: "REMERAS", tienda: "T-2" },
        { pedido: "P1", grupo: "SHOES", tienda: "T-1" },
        { pedido: "P2", grupo: "ACCESORIOS", tienda: "T-1" },
      ]),
      vigentes
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.unidades).toBe(15);
    expect(r.seller).toBe("CHEEKY");
    // CAL/PERF y el resto en olas separadas; dentro de cada una, por número de tienda.
    expect(r.lineas.map((x) => `${x.subola}/${x.grupo}/${x.tienda}`)).toEqual(["CAL/PERF/SHOES/T-1", "CAL/PERF/ACCESORIOS/T-1", "RESTO/REMERAS/T-1", "RESTO/REMERAS/T-2"]);
    // Cada línea guarda la fecha de su pedido: se lee el WMS solo desde la del más viejo para verificar.
    expect(r.lineas.map((x) => x.fecha)).toEqual(["2026-10-26", "2026-10-26", "2026-10-26", "2026-10-26"]);
    expect(r.cantidadSubolas).toBe(2);
  });

  it("con una sola ola el plan cuenta como una ola, aunque junte varios grupos, y no guarda nombre aparte para CAL/PERF", () => {
    const lineas = [
      { pedido: "P1", grupo: "SHOES", tienda: "T-1" },
      { pedido: "P1", grupo: "REMERAS", tienda: "T-1" },
      { pedido: "P2", grupo: "ACCESORIOS", tienda: "T-1" },
    ];
    const r = emparejarConLineasVigentes(plan(lineas, { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK", unaSolaOla: true }), vigentes);
    if (!r.ok) throw new Error(r.error);
    expect(r.cantidadSubolas).toBe(1);
    expect(r.nombreCalPerf).toBeNull();
    expect(r.lineas.map((x) => x.subola)).toEqual(["TODOS", "TODOS", "TODOS"]);

    const porGrupo = emparejarConLineasVigentes(plan(lineas, { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK" }), vigentes);
    expect(porGrupo.ok && [porGrupo.cantidadSubolas, porGrupo.nombreCalPerf]).toEqual([2, "MIE C/P CHK"]);
  });

  it("el nombre de la ola CAL/PERF solo se guarda si el plan lleva CAL/PERF", () => {
    const conCalPerf = emparejarConLineasVigentes(
      plan([{ pedido: "P1", grupo: "SHOES", tienda: "T-1" }, { pedido: "P1", grupo: "REMERAS", tienda: "T-1" }], { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK" }),
      vigentes
    );
    const sinCalPerf = emparejarConLineasVigentes(plan([{ pedido: "P1", grupo: "REMERAS", tienda: "T-1" }], { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK" }), vigentes);
    expect(conCalPerf.ok && conCalPerf.nombreCalPerf).toBe("MIE C/P CHK");
    expect(sinCalPerf.ok && sinCalPerf.nombreCalPerf).toBeNull();
  });

  it("rechaza una línea que ya no figura pendiente", () => {
    const r = emparejarConLineasVigentes(plan([{ pedido: "P9", grupo: "REMERAS", tienda: "T-1" }]), vigentes);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/ya no figura pendiente/) });
  });

  it("rechaza un plan que mezcla Reposición y B2B", () => {
    const r = emparejarConLineasVigentes(plan([{ pedido: "P3", grupo: "REMERAS", tienda: "T-1" }]), vigentes);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/mezcla tipos/) });
  });

  it("rechaza un plan que mezcla marcas (compara marcaId y muestra el seller)", () => {
    const r = emparejarConLineasVigentes(plan([{ pedido: "P1", grupo: "REMERAS", tienda: "T-1" }, { pedido: "P4", grupo: "REMERAS", tienda: "T-1" }]), vigentes);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/mezcla marcas: .* es de AWADA y el plan es de CHEEKY/) });
  });

  it("rechaza un plan de AWADA: se planifica desde su propio modo", () => {
    const r = emparejarConLineasVigentes(plan([{ pedido: "P4", grupo: "REMERAS", tienda: "T-1" }], { marcaId: AWADA }), vigentes);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/^AWADA se planifica desde el modo AWADA/) });
  });

  it("B2B: rechaza mezclar PES con otros y Retira con Transporte (sin dato cuenta como Transporte)", () => {
    const b2b = (lineas: ClaveLinea[], esPes: boolean, retira: boolean) => emparejarConLineasVigentes(plan(lineas, { tipo: "B2B", esPes, retira }), vigentes);
    const pes = { pedido: "PES1", grupo: "REMERAS", tienda: "T-1" };
    const w1 = { pedido: "W1", grupo: "REMERAS", tienda: "T-1" };
    expect(b2b([pes], true, true).ok).toBe(true);
    expect(b2b([w1], false, false).ok).toBe(true);
    expect(b2b([pes], false, true)).toMatchObject({ ok: false, error: expect.stringMatching(/mezcla pedidos PES con otros: .* es PES y el plan no es PES/) });
    expect(b2b([pes], true, false)).toMatchObject({ ok: false, error: expect.stringMatching(/mezcla Retira con Transporte: .* retira y el plan va por transporte/) });
    expect(b2b([w1], false, true)).toMatchObject({ ok: false, error: expect.stringMatching(/va por transporte y el plan retira/) });
  });

  it("con la lectura vacía no hay nada que planificar", () => {
    const r = emparejarConLineasVigentes(plan([{ pedido: "P1", grupo: "REMERAS", tienda: "T-1" }]), new Map());
    expect(r.ok).toBe(false);
  });
});

describe("olas de hasta 3.000 u. y tandas de tiendas", () => {
  // Línea con unidades: CAL/PERF si el grupo es SHOES, si no va al Resto.
  const u = (tienda: string, uniPend: number, grupo = "REMERAS", pedido = "P1") => ({ pedido, grupo, tienda, subola: grupo === "SHOES" ? "CAL/PERF" : grupo, uniPend });

  it("ordena tiendas por número, no como texto", () => {
    expect(["1648", "998", "1562", "10"].sort(compararTiendas)).toEqual(["10", "998", "1562", "1648"]);
  });

  it("separa CAL/PERF del resto y no parte lo que entra en una ola", () => {
    const r = olasDelPlan([u("1579", 800), u("1562", 900, "SHOES"), u("1562", 1200, "BUZOS")], false);
    if (!r.ok) throw new Error(r.error);
    expect(r.olas.map((o) => [o.ola, o.unidades, o.lineas.map((l) => l.tienda)])).toEqual([
      ["CAL/PERF", 900, ["1562"]],
      ["RESTO", 2000, ["1562", "1579"]],
    ]);
  });

  it("una ola de más de 3.000 u. se parte en olas consecutivas sin cortar líneas", () => {
    const r = olasDelPlan([u("1621", 1500, "A"), u("1621", 1400, "B"), u("1621", 1300, "C"), u("1621", 800, "D")], false);
    if (!r.ok) throw new Error(r.error);
    expect(r.olas.map((o) => [o.ola, o.unidades])).toEqual([
      ["RESTO A", 2900],
      ["RESTO B", 2100],
    ]);
    expect(r.olas.every((o) => o.unidades <= 3000)).toBe(true);
  });

  it("CAL/PERF y una sola ola también respetan el límite", () => {
    const cp = olasDelPlan([u("1", 2000, "SHOES", "P1"), u("2", 2000, "SHOES", "P2")], false);
    expect(cp.ok && cp.olas.map((o) => o.ola)).toEqual(["CAL/PERF A", "CAL/PERF B"]);
    const todos = olasDelPlan([u("1", 2000, "SHOES"), u("2", 2000)], true);
    expect(todos.ok && todos.olas.map((o) => [o.ola, o.unidades])).toEqual([
      ["TODOS A", 2000],
      ["TODOS B", 2000],
    ]);
  });

  it("una línea sola de más de 3.000 u. no se puede mandar", () => {
    expect(olasDelPlan([u("1", 3200)], false)).toMatchObject({ ok: false, error: expect.stringMatching(/hasta 3000/) });
  });

  it("nombres: la ola partida agrega su letra; la tanda, su número", () => {
    const plan = { nombre: "FRA 2 CHK 2", nombreCalPerf: "FRA 2 C/P CHK 2" };
    expect(nombreDeOla(plan, "RESTO")).toBe("FRA 2 CHK 2");
    expect(nombreDeOla(plan, "RESTO A")).toBe("FRA 2 CHK 2A");
    expect(nombreDeOla(plan, "CAL/PERF B")).toBe("FRA 2 C/P CHK 2B");
    expect(nombreDeOla({ nombre: "MIE CHK", nombreCalPerf: null }, "TODOS A")).toBe("MIE CHK A");
    expect(nombreDeTanda("FRA 2 CHK", 3, 4)).toBe("FRA 2 CHK 3");
    expect(nombreDeTanda("FRA 2 CHK", 1, 1)).toBe("FRA 2 CHK");
  });

  it("tandas por número de tienda: corta antes de pasar 3.000 u. de Resto; la tienda grande va sola", () => {
    const lineas = [
      u("1562", 900), u("1562", 300, "SHOES"),
      u("1579", 1000),
      u("1610", 820),
      u("1621", 4980), // no entra en una línea: se arma en dos
      u("1643", 1400),
      u("1648", 1450),
      u("1702", 1640), u("1702", 520, "SHOES"),
    ].flatMap((l) => (l.uniPend > 3000 ? [{ ...l, grupo: "A", uniPend: 2900 }, { ...l, grupo: "B", uniPend: l.uniPend - 2900 }] : [l]));
    const t = dividirEnTandas(lineas, { min: 2400, max: 3000 });
    expect(t.map((x) => [x.numero, x.tiendas, x.unidadesResto, x.unidadesCalPerf, x.tiendaGrande, x.bajoMinimo])).toEqual([
      [1, ["1562", "1579", "1610"], 2720, 300, false, false],
      [2, ["1621"], 4980, 0, true, false],
      [3, ["1643", "1648"], 2850, 0, false, false],
      [4, ["1702"], 1640, 520, false, true],
    ]);
    // Cada tanda arma olas de hasta 3.000 u.: la tienda grande en RESTO A y RESTO B.
    const olas = olasDelPlan(t[1].lineas, false);
    expect(olas.ok && olas.olas.map((o) => [o.ola, o.unidades])).toEqual([
      ["RESTO A", 2900],
      ["RESTO B", 2080],
    ]);
  });

  it("emparejar asigna a cada línea su ola partida", () => {
    const CHEEKY = "8d5f2a52-6c1b-4f0e-9a51-6f0c1d2e3a4b";
    const vigente = (uniPend: number) => ({ tipoOrden: "REP" as const, uniPend, marcaId: CHEEKY, seller: "CHEEKY", nombrePedido: "CHK", fecha: "2026-12-10", retira: null });
    const vigentes = new Map([
      [claveLinea({ pedido: "P1", grupo: "A", tienda: "1621" }), vigente(2000)],
      [claveLinea({ pedido: "P1", grupo: "B", tienda: "1621" }), vigente(2000)],
    ]);
    const r = emparejarConLineasVigentes(
      {
        nombre: "FRA 2 CHK 2",
        nombreCalPerf: null,
        unaSolaOla: false,
        tipo: "REP",
        esPes: null,
        retira: null,
        marcaId: CHEEKY,
        lineas: [{ pedido: "P1", grupo: "A", tienda: "1621" }, { pedido: "P1", grupo: "B", tienda: "1621" }],
      },
      vigentes,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.lineas.map((l) => l.subola)).toEqual(["RESTO A", "RESTO B"]);
    expect(r.cantidadSubolas).toBe(2);
  });
});

describe("conPend y nombreDeOla en modo Pickeados", () => {
  it("las olas de Pickeados terminan en PEND (también las partidas y las de CAL/PERF)", () => {
    expect(conPend("MAR CHK")).toBe("MAR CHK PEND");
    expect(conPend("MAR CHK PEND")).toBe("MAR CHK PEND");
    expect(conPend("mar chk pend")).toBe("mar chk pend");
    expect(conPend("SUSPEND")).toBe("SUSPEND PEND");
    expect(conPend("X".repeat(60))).toBe(`${"X".repeat(55)} PEND`);
    expect(conPend("X".repeat(60)).length).toBe(60);
    const plan = { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK", pickeados: true };
    expect(nombreDeOla(plan, "RESTO")).toBe("MIE CHK PEND");
    expect(nombreDeOla(plan, "RESTO B")).toBe("MIE CHK B PEND");
    expect(nombreDeOla(plan, "CAL/PERF")).toBe("MIE C/P CHK PEND");
    expect(nombreDeOla({ ...plan, pickeados: false }, "RESTO")).toBe("MIE CHK");
  });
});
