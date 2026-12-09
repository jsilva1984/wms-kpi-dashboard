import { describe, expect, it } from "vitest";

import { armarCsv, celdaDecimal, celdaTexto } from "@/lib/datos/csv";

describe("celdaTexto", () => {
  it("deja texto simple igual", () => {
    expect(celdaTexto("MAYORISTA")).toBe("MAYORISTA");
  });

  it("neutraliza fórmulas (=, +, -, @, tab)", () => {
    expect(celdaTexto("=1+1")).toBe("'=1+1");
    expect(celdaTexto("+5")).toBe("'+5");
    expect(celdaTexto("-5")).toBe("'-5");
    expect(celdaTexto("@SUMA")).toBe("'@SUMA");
    expect(celdaTexto("\tx")).toBe("'\tx");
  });

  it("comillas si hay ; \" o saltos de línea (duplica comillas)", () => {
    expect(celdaTexto('a;"b"')).toBe('"a;""b"""');
    expect(celdaTexto("a\nb")).toBe('"a\nb"');
  });
});

describe("celdaDecimal", () => {
  it("coma decimal y decimales fijos", () => {
    expect(celdaDecimal(33.3333, 1)).toBe("33,3");
    expect(celdaDecimal(0, 1)).toBe("0,0");
    expect(celdaDecimal(100, 2)).toBe("100,00");
  });
});

describe("armarCsv", () => {
  it("BOM + encabezado escapado + filas con ; y CRLF final", () => {
    expect(armarCsv(["A", "B;C"], [["1", "2"]])).toBe('﻿A;"B;C"\r\n1;2\r\n');
  });
});
