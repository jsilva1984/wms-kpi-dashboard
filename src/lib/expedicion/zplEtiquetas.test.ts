import { describe, expect, it } from "vitest";

import { textoEtiqueta, textosDeLote } from "@/schemas/expedicion/etiquetas";

import { cmADots, zplDeEtiquetas, zplHojaEtiquetas } from "./zplEtiquetas";

/*
 * Números del Panel (imprimir-etiquetas.js) con dpi 203, ancho 10 cm, largo 15 cm, calculados a mano:
 *   anchoDots       = round(10 / 2.54 * 203) = round(799.21)  = 799
 *   largoDots       = round(15 / 2.54 * 203) = round(1198.82) = 1199
 *   margenX         = round(799 * 0.1)       = round(79.9)    = 80
 *   altoBarra       = round(799 * 0.35)      = round(279.65)  = 280
 *   zonaAlto        = round(1199 / 2)        = round(599.5)   = 600
 *   separacionTexto = round(600 * 0.06)      = 36
 *   margenVertical  = round((600 - 280 - 36 - 90) / 2) = 97
 *   código 1: barraY = 97,        textoY = 97 + 280 + 36  = 413
 *   código 2: barraY = 600 + 97 = 697, textoY = 697 + 280 + 36 = 1013
 */
const PAR_PANEL = [
  "^XA",
  "^PW799",
  "^LL1199",
  "^FO80,97",
  "^BY3,3,280",
  "^BCN,,N,N,N",
  "^FDinterlocal-03724^FS",
  "^FO80,413",
  "^A0N,90,75",
  "^FDinterlocal-03724^FS",
  "^FO80,697",
  "^BY3,3,280",
  "^BCN,,N,N,N",
  "^FDinterlocal-03725^FS",
  "^FO80,1013",
  "^A0N,90,75",
  "^FDinterlocal-03725^FS",
  "^XZ",
].join("\n");

const UNO_PANEL = [
  "^XA",
  "^PW799",
  "^LL1199",
  "^FO80,97",
  "^BY3,3,280",
  "^BCN,,N,N,N",
  "^FDinterlocal-03726^FS",
  "^FO80,413",
  "^A0N,90,75",
  "^FDinterlocal-03726^FS",
  "^XZ",
].join("\n");

describe("cmADots", () => {
  it("10 × 15 cm a 203 dpi", () => {
    expect(cmADots(10, 203)).toBe(799);
    expect(cmADots(15, 203)).toBe(1199);
  });
});

describe("zplHojaEtiquetas", () => {
  it("un par es idéntico al ZPL del Panel", () => {
    expect(zplHojaEtiquetas(["interlocal-03724", "interlocal-03725"])).toBe(PAR_PANEL);
  });

  it("un solo código ocupa la mitad de arriba y no dibuja la de abajo", () => {
    expect(zplHojaEtiquetas(["interlocal-03726"])).toBe(UNO_PANEL);
    expect(zplHojaEtiquetas(["interlocal-03726", undefined])).toBe(UNO_PANEL);
  });
});

describe("zplDeEtiquetas", () => {
  it("impar → la última hoja lleva un solo código", () => {
    const hojas = zplDeEtiquetas(textosDeLote(3724, 3726));
    expect(hojas).toEqual([PAR_PANEL, UNO_PANEL]);
    expect(hojas[1]?.match(/\^BCN/g)).toHaveLength(1);
  });

  it("unidas con \\n equivalen a construirZplLote del Panel", () => {
    expect(zplDeEtiquetas(textosDeLote(3724, 3726)).join("\n")).toBe(`${PAR_PANEL}\n${UNO_PANEL}`);
  });

  it("500 textos → 250 hojas, cada una completa con 2 códigos y en orden", () => {
    const textos = textosDeLote(3724, 3724 + 499);
    expect(textos).toHaveLength(500);
    const hojas = zplDeEtiquetas(textos);
    expect(hojas).toHaveLength(250);
    hojas.forEach((h, i) => {
      expect(h.startsWith("^XA\n")).toBe(true);
      expect(h.endsWith("\n^XZ")).toBe(true);
      expect(h.match(/\^BCN,,N,N,N/g)).toHaveLength(2);
      expect(h).toContain(`^FD${textoEtiqueta(3724 + 2 * i)}^FS`);
      expect(h).toContain(`^FD${textoEtiqueta(3724 + 2 * i + 1)}^FS`);
    });
    expect(hojas[249]).toContain("^FDinterlocal-04223^FS");
  });

  it("sin textos, sin hojas", () => {
    expect(zplDeEtiquetas([])).toEqual([]);
  });
});
