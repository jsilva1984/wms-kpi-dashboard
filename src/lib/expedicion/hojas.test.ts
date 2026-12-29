import { describe, expect, it } from "vitest";

import { agruparLocales, bultosDeGuia, nombreDeCliente, totalesEnvios } from "./hojas";

describe("bultosDeGuia", () => {
  it("usa el packing list cuando está completo", () => {
    expect(bultosDeGuia({ cajas: 10, bultos_insumos: 3, bultos_producto: 7 }, false)).toEqual({ producto: 7, insumos: 3 });
    expect(bultosDeGuia({ cajas: 4, bultos_insumos: 0, bultos_producto: 4 }, false)).toEqual({ producto: 4, insumos: 0 });
  });

  it("sin packing list, todas las cajas son producto", () => {
    expect(bultosDeGuia({ cajas: 10, bultos_insumos: null, bultos_producto: null }, false)).toEqual({ producto: 10, insumos: 0 });
  });

  it("no usa un packing list viejo", () => {
    expect(bultosDeGuia({ cajas: 12, bultos_insumos: 3, bultos_producto: 7 }, true)).toEqual({ producto: 12, insumos: 0 });
  });
});

describe("nombreDeCliente", () => {
  it("saca el código inicial", () => {
    expect(nombreDeCliente("1497 DISTRITO ARCOS", "1497")).toBe("DISTRITO ARCOS");
    expect(nombreDeCliente(" 1497 ", "1497")).toBe("");
  });

  it("deja el texto si no empieza con el código", () => {
    expect(nombreDeCliente("DISTRITO ARCOS", "1497")).toBe("DISTRITO ARCOS");
  });
});

describe("totalesEnvios", () => {
  it("suma producto e insumos", () => {
    expect(totalesEnvios([{ producto: 5, insumos: 2 }, { producto: 1, insumos: 0 }])).toEqual({
      envios: 2,
      producto: 6,
      insumos: 2,
      bultos: 8,
    });
    expect(totalesEnvios([])).toEqual({ envios: 0, producto: 0, insumos: 0, bultos: 0 });
  });
});

describe("agruparLocales", () => {
  it("agrupa por código, ordena numéricamente y prefiere el nombre del maestro", () => {
    const locales = agruparLocales(
      [
        { codigo: "1254", nombre: "", bultos: 2 },
        { codigo: "300", nombre: "DEL ENVIO", bultos: 1 },
        { codigo: "1254", nombre: "OUTLET", bultos: 3 },
      ],
      new Map([["300", "DEL MAESTRO"]]),
      new Map([["1254", ["Lunes Propios"]]]),
    );
    expect(locales).toEqual([
      { codigo: "300", nombre: "DEL MAESTRO", grupos: [], envios: 1, bultos: 1 },
      { codigo: "1254", nombre: "OUTLET", grupos: ["Lunes Propios"], envios: 2, bultos: 5 },
    ]);
  });
});
