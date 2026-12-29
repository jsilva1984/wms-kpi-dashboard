import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import type { DetalleHojaResponse, Envio } from "@/schemas/expedicion/hojasRuta";

import { armarPdfHoja, modulosCode128 } from "./hojaPdf";

/** Patrones del estándar, copiados aparte de la tabla del módulo. */
const PATRONES: Record<string, string> = {
  "231113": "H",
  "112313": "D",
  "231131": "R",
  "122132": "-",
  "311222": "8",
  "123221": "1",
  "221132": "3",
};

describe("modulosCode128", () => {
  const modulos = modulosCode128("HDR-813");
  const simbolos = Array.from({ length: 9 }, (_, i) => modulos.slice(i * 6, i * 6 + 6).join(""));

  it("mide 11 módulos por símbolo y 13 el final", () => {
    expect(modulos.reduce((a, b) => a + b, 0)).toBe(11 * (7 + 2) + 13);
    expect(modulos.slice(-7).join("")).toBe("2331112");
    expect(modulos).toHaveLength(9 * 6 + 7);
  });

  it("empieza en set B y al decodificarlo vuelve el texto", () => {
    expect(simbolos[0]).toBe("211214");
    expect(simbolos.slice(1, 8).map((s) => PATRONES[s]).join("")).toBe("HDR-813");
  });

  it("lleva el dígito de control", () => {
    // 104 + 40·1 + 36·2 + 50·3 + 13·4 + 24·5 + 17·6 + 19·7 = 773; 773 mod 103 = 52 → 213311.
    expect(simbolos[8]).toBe("213311");
  });

  it("todo símbolo mide 11 módulos, con barras pares", () => {
    for (let c = 32; c <= 126; c++) {
      const s = modulosCode128(String.fromCharCode(c)).slice(6, 12);
      expect(s.reduce((a, b) => a + b, 0)).toBe(11);
      expect(((s[0] ?? 0) + (s[2] ?? 0) + (s[4] ?? 0)) % 2).toBe(0);
    }
  });

  it("rechaza lo que no entra en el set B", () => {
    expect(() => modulosCode128("AÑO")).toThrow();
    expect(() => modulosCode128("")).toThrow();
  });
});

describe("armarPdfHoja", () => {
  const envio = (i: number): Envio => ({
    tipo: i % 2 === 0 ? "interlocal" : "guia",
    id: i + 1,
    referencia: String(5000 + i),
    origen: i % 2 === 0 ? "33000 CASA CENTRAL" : "CD",
    detalle: null,
    observaciones: i === 0 ? "Frágil → arriba" : null,
    producto: 3,
    insumos: i % 2,
    sinSeparar: false,
    creadoEn: "2026-12-28T10:00:00-03:00",
    reciente: true,
    incluido: true,
  });
  const detalle = (cantidad: number): DetalleHojaResponse => ({
    hoja: {
      id: 813,
      version: 1,
      fecha: "2026-12-28",
      local: { codigo: "1017", nombre: "LOCAL DE PRUEBA" },
      estado: "borrador",
      envios: cantidad,
      bultos: 0,
      transporte: null,
      patente: null,
      chofer: null,
      creadaPor: null,
      creadaEn: "2026-12-28T10:00:00-03:00",
      impresaPor: null,
      impresaEn: null,
      bloqueo: null,
    },
    envios: Array.from({ length: cantidad }, (_, i) => envio(i)),
  });
  const paginas = async (cantidad: number): Promise<number> => {
    const pdf = await armarPdfHoja(detalle(cantidad));
    return (await PDFDocument.load(await pdf.arrayBuffer())).getPageCount();
  };

  it("entra en una página con pocos envíos y sigue en otras con muchos", async () => {
    expect(await paginas(5)).toBe(1);
    expect(await paginas(120)).toBeGreaterThan(2);
  });
});
