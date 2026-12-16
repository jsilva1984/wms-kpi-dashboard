import { describe, expect, it } from "vitest";

import { filasDesdeLibro } from "@/lib/seguimiento/excel";
import { codigoInicial, estadoContenedor, normalizarLocal, resolverCliente } from "@/lib/seguimiento/estados";

describe("filasDesdeLibro", () => {
  it("lee todas las hojas con contenedor y ENVIAR A, sin duplicados", () => {
    const r = filasDesdeLibro([
      {
        nombre: "RESERVADO CHK",
        filas: [
          ["REMANENTE RESERVADO", "contenedor", "ENVIAR A", "Total", "Observacion"],
          ["CBA. PASEO LIBERTAD", "ci1332764", " cba paseo  libertad ", "34", ""],
          ["X", "", "LINIERS", "1", ""],
        ],
      },
      {
        nombre: "SURTIDO CHK",
        filas: [
          ["SURTIDO", "contenedor", "ENVIAR A", "Total", "Observacion"],
          ["SURTIDO CD", "GU1344224", "LINIERS", "43", "TIENE INVIERNO"],
          ["SURTIDO CD", "CI1332764", "LINIERS", "5", ""],
        ],
      },
      { nombre: "Notas", filas: [["algo"]] },
    ]);
    expect(r.filas).toEqual([
      { hoja: "RESERVADO CHK", origen: "CBA. PASEO LIBERTAD", contenedor: "CI1332764", enviarA: "CBA PASEO LIBERTAD", unidades: 34, observacion: null },
      { hoja: "SURTIDO CHK", origen: "SURTIDO CD", contenedor: "GU1344224", enviarA: "LINIERS", unidades: 43, observacion: "TIENE INVIERNO" },
    ]);
    expect(r.porHoja).toEqual({ "RESERVADO CHK": 1, "SURTIDO CHK": 1 });
    expect(r.hojasIgnoradas).toEqual(["Notas"]);
    expect(r.duplicados).toEqual(["CI1332764"]);
  });
});

describe("estadoContenedor", () => {
  const pre = [{ cliente: "1112 - CBA. PASEO LIBERTAD-CHEEK S.A.", remito: "1056-00570444", generado: true }];
  const pendiente = [{ cliente: "1112 - CBA. PASEO LIBERTAD-CHEEK S.A.", remito: null, generado: false }];
  it("despacho manda sobre el predespacho", () => {
    expect(estadoContenedor([{ guia: 1, estado: "DP_COT_OK", fecha: "2026-12-15", transporte: null }], pre).estado).toBe("DESP");
    expect(estadoContenedor([{ guia: 1, estado: "DP_INICIADO", fecha: "2026-12-15", transporte: null }], []).estado).toBe("ENV");
  });
  it("predespacho solo con el remito generado; pendiente = sin predespacho", () => {
    expect(estadoContenedor([], pre).estado).toBe("OK");
    expect(estadoContenedor([], pendiente).estado).toBe("SIN");
    expect(estadoContenedor([], [...pendiente, ...pre]).estado).toBe("OK");
    expect(estadoContenedor([], []).estado).toBe("SIN");
  });
  it("código inicial con o sin guión", () => {
    expect(codigoInicial("7464 AW-ALTO PALERMO")).toBe("7464");
    expect(codigoInicial("SIN CODIGO")).toBeNull();
  });
});

describe("resolverCliente", () => {
  const clientes = [
    { codigo: "1112", nombre: "CBA. PASEO LIBERTAD-CHEEK S.A." },
    { codigo: "1634", nombre: "SALTA PASEO LIBERTAD - AMA SRL" },
    { codigo: "1012", nombre: "MORON PLAZA OESTE" },
    { codigo: "2311", nombre: "CQ-MORON PLAZA OESTE - CHEEK S.A." },
    { codigo: "1200", nombre: "LINIERS PLAZA SHOPPING-CHEEK S.A." },
  ];
  it("resuelve por palabras completas y desempata por prefijo", () => {
    expect(normalizarLocal("CBA. PASEO LIBERTAD-CHEEK S.A.")).toBe("CBA PASEO LIBERTAD");
    expect(resolverCliente("CBA PASEO LIBERTAD", clientes)).toBe("1112");
    expect(resolverCliente("MORON PLAZA OESTE", clientes)).toBe("1012");
    expect(resolverCliente("LINIERS", clientes)).toBe("1200");
    expect(resolverCliente("PASEO LIBERTAD", clientes)).toBeNull();
    expect(resolverCliente("TERRAZAS DE MAYO", clientes)).toBeNull();
  });
});
