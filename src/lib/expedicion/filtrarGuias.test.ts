import { describe, expect, it } from "vitest";

import { ESTADO_COT_OK, MAX_GUIAS_PDF, SIN_GRUPO, type Guia } from "@/schemas/expedicion/guias";

import { FILTROS_VACIOS, filtrarGuias, hojasEstimadas, partirEnTandas, resumirGuias } from "./filtrarGuias";

const guia = (cambios: Partial<Guia>): Guia => ({
  cabId: 1,
  numero: 1000,
  tipo: "PROPIO",
  cliente: "1497 DISTRITO ARCOS",
  grupos: [],
  transporte: null,
  estado: ESTADO_COT_OK,
  cajas: 1,
  unidades: 10,
  bultosInsumos: null,
  bultosProducto: null,
  creadaEn: "2026-01-05T12:00:00Z",
  copias: 2,
  impresaEn: null,
  impresaPor: null,
  aMano: false,
  veces: 0,
  ultimoError: null,
  ...cambios,
});

const LISTA: Guia[] = [
  guia({ cabId: 3, numero: 45812, cliente: "0210 CÓRDOBA SHOPPING", grupos: ["INTERIOR", "NORTE"] }),
  guia({ cabId: 2, numero: 45811, tipo: "CLIENTE", cliente: "7001 Peña Hnos." }),
  guia({ cabId: 1, numero: 45790, grupos: ["AMBA"], estado: "PENDIENTE" }),
];

const ids = (guias: readonly Guia[]) => guias.map((g) => g.cabId);

describe("filtrarGuias", () => {
  it("sin filtros devuelve todo en el mismo orden", () => {
    expect(ids(filtrarGuias(LISTA, FILTROS_VACIOS))).toEqual([3, 2, 1]);
  });

  it("busca por parte del número", () => {
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, texto: " 4581 " }))).toEqual([3, 2]);
  });

  it("busca por cliente sin acentos ni mayúsculas", () => {
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, texto: "cordoba" }))).toEqual([3]);
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, texto: "PENA" }))).toEqual([2]);
  });

  it("filtra por tipo y por grupo", () => {
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, tipo: "PROPIO" }))).toEqual([3, 1]);
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, grupo: "NORTE" }))).toEqual([3]);
    expect(ids(filtrarGuias(LISTA, { ...FILTROS_VACIOS, grupo: SIN_GRUPO }))).toEqual([2]);
  });

  it("combina los filtros", () => {
    expect(ids(filtrarGuias(LISTA, { texto: "458", tipo: "PROPIO", grupo: "AMBA" }))).toEqual([]);
  });
});

describe("resumirGuias", () => {
  it("cuenta guías, sin COT y bultos", () => {
    expect(resumirGuias([guia({ cajas: 3 }), guia({ cajas: 4, estado: "PENDIENTE" })])).toEqual({
      guias: 2,
      sinCot: 1,
      bultos: 7,
    });
    expect(resumirGuias([])).toEqual({ guias: 0, sinCot: 0, bultos: 0 });
  });
});

describe("hojasEstimadas", () => {
  it("suma copias y un remito por caja", () => {
    expect(hojasEstimadas([guia({ copias: 2, cajas: 5 })])).toBe(7);
  });

  it("CLIENTE no lleva remito", () => {
    expect(hojasEstimadas([guia({ tipo: "CLIENTE", copias: 3, cajas: 5 })])).toBe(3);
  });

  it("copias sin leer cuentan 0", () => {
    expect(hojasEstimadas([guia({ copias: null, cajas: 5 })])).toBe(5);
  });
});

describe("partirEnTandas", () => {
  it("corta en MAX_GUIAS_PDF y conserva el orden", () => {
    const items = Array.from({ length: MAX_GUIAS_PDF * 2 + 1 }, (_, i) => i);
    const tandas = partirEnTandas(items);
    expect(tandas.map((t) => t.length)).toEqual([MAX_GUIAS_PDF, MAX_GUIAS_PDF, 1]);
    expect(tandas.flat()).toEqual(items);
  });

  it("sin guías, sin tandas", () => {
    expect(partirEnTandas([])).toEqual([]);
  });
});
