import { describe, expect, it } from "vitest";

import type { CantidadesTraspaso } from "@/schemas/expedicion/traspaso";

import { compararCantidades, compararPackHold, partirEnTandas, todoCoincide } from "./traspaso";

const filas = (n: number) => Array.from({ length: n }, (_, id) => ({ id }));

const CANTIDADES: CantidadesTraspaso = {
  interlocales: 10,
  pendientes: 2,
  etiquetas: 15,
  hojas: 3,
  envios: 12,
  guiasEnHoja: 4,
  controles: 2,
  bultos: 20,
  lecturas: 0,
};

describe("partirEnTandas", () => {
  it("respeta el orden y el tamaño de cada tipo, sin perder filas", () => {
    const tandas = partirEnTandas({
      controles: filas(101),
      items: filas(1000),
      guias: [],
      interlocales: filas(801),
      hojas: filas(1),
    });
    expect(tandas.map((t) => [t.tipo, t.numero, t.de, t.filas.length])).toEqual([
      ["hojas", 1, 1, 1],
      ["interlocales", 1, 3, 400],
      ["interlocales", 2, 3, 400],
      ["interlocales", 3, 3, 1],
      ["items", 1, 1, 1000],
      ["controles", 1, 2, 100],
      ["controles", 2, 2, 1],
    ]);
    expect(tandas.filter((t) => t.tipo === "interlocales").flatMap((t) => t.filas)).toEqual(filas(801));
  });

  it("sin filas no hay tandas", () => {
    expect(partirEnTandas({ hojas: [], interlocales: [], guias: [], items: [], controles: [] })).toEqual([]);
  });
});

describe("compararCantidades", () => {
  it("coincide solo si todas son iguales, también en cero", () => {
    const iguales = compararCantidades(CANTIDADES, { ...CANTIDADES });
    expect(iguales).toHaveLength(9);
    expect(todoCoincide(iguales)).toBe(true);

    const distintas = compararCantidades(CANTIDADES, { ...CANTIDADES, lecturas: 1 });
    expect(todoCoincide(distintas)).toBe(false);
    expect(distintas.filter((f) => !f.coincide).map((f) => f.etiqueta)).toEqual(["Otras lecturas"]);
  });

  it("sin archivo no coincide nada", () => {
    const sinArchivo = compararCantidades(null, CANTIDADES);
    expect(sinArchivo[0]).toMatchObject({ archivo: null, tablero: 10, coincide: false });
    expect(todoCoincide(sinArchivo)).toBe(false);
  });
});

describe("compararPackHold", () => {
  const archivo = { layout: 7, guias: 5, contenedores: 9, posiciones: 2, planes: 3, posicionesDePlanes: 4, eventos: 0 };

  it("antes de importar no coincide nada, ni los ceros", () => {
    const filas = compararPackHold(archivo, null);
    expect(filas.every((f) => f.tablero === null && !f.coincide)).toBe(true);
  });

  it("marca solo lo distinto", () => {
    expect(todoCoincide(compararPackHold(archivo, archivo))).toBe(true);
    const filas = compararPackHold(archivo, { ...archivo, posiciones: 1 });
    expect(filas.filter((f) => !f.coincide).map((f) => f.clave)).toEqual(["posiciones"]);
  });
});
