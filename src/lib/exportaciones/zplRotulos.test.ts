import { describe, expect, it } from "vitest";

import { ETIQUETA_ZEBRA } from "@/schemas/exportaciones/zebra";

import type { RotuloExportacion } from "./rotulos";
import { ALTO_MINIMO, altoDeFuente, escaparZpl, zplDeRotulo, zplDeRotulos } from "./zplRotulos";

const base: RotuloExportacion = {
  exportador: "CHEEK SA",
  cuitExportador: "30-67729108-3",
  importador: "QUATRO & DOMENICO SL.",
  idFiscalImportador: "B12345678",
  descripcion: "PRENDAS DE VESTIR Y ACCESORIOS",
  destino: "ESPAÑA",
  origen: "HECHO EN ARGENTINA",
  kgBrutos: "18,40",
  kgNetos: "17,90",
  numero: 3,
  total: 10,
};

/** Altos de fuente (^A0N,h,w) en orden de aparición. */
function altosDeFuente(zpl: string): number[] {
  return [...zpl.matchAll(/\^A0N,(\d+),(\d+)/g)].map((m) => Number(m[1]));
}

/** El ^A0 del campo cuyo ^FD es exactamente `texto` (escapado). */
function altoDelCampo(zpl: string, texto: string): number {
  const linea = zpl.split("\n").find((l) => l.includes(`^FD${texto}^FS`));
  if (!linea) throw new Error(`No encontré el campo ${texto}`);
  const m = /\^A0N,(\d+),/.exec(linea);
  if (!m) throw new Error(`El campo ${texto} no tiene ^A0`);
  return Number(m[1]);
}

describe("escaparZpl", () => {
  it("escapa ^, ~ y \\ para ^FH\\", () => {
    expect(escaparZpl("A^B~C\\D")).toBe("A\\5EB\\7EC\\5CD");
  });

  it("no re-escapa la barra de sus propios escapes", () => {
    expect(escaparZpl("\\^")).toBe("\\5C\\5E");
  });

  it("colapsa espacios y saltos de línea", () => {
    expect(escaparZpl("  HOLA \n\t  MUNDO  ")).toBe("HOLA MUNDO");
  });

  it("deja Ñ y tildes tal cual (UTF-8 con ^CI28)", () => {
    expect(escaparZpl("ESPAÑA ÁÉÍÓÚ ü")).toBe("ESPAÑA ÁÉÍÓÚ ü");
  });
});

describe("altoDeFuente", () => {
  it("un texto corto usa el máximo", () => {
    expect(altoDeFuente("UY", 752, 1, 56, 30)).toBe(56);
  });

  it("un texto largo achica la fuente sin bajar del mínimo", () => {
    const largo = "COMERCIALIZADORA INTERNACIONAL DE INDUMENTARIA Y ACCESORIOS DEL SUR SOCIEDAD ANONIMA";
    const h = altoDeFuente(largo, 752, 2, 56, 30);
    expect(h).toBeLessThan(56);
    expect(h).toBeGreaterThanOrEqual(30);
  });

  it("si no entra ni con el mínimo, devuelve el mínimo", () => {
    expect(altoDeFuente("X".repeat(500), 752, 2, 56, 30)).toBe(30);
  });

  it("más líneas permiten una fuente más grande", () => {
    const t = "PRENDAS DE VESTIR Y ACCESORIOS VARIOS DE TEMPORADA";
    expect(altoDeFuente(t, 752, 2, 80, 30)).toBeGreaterThan(altoDeFuente(t, 752, 1, 80, 30));
  });
});

describe("zplDeRotulo", () => {
  const zpl = zplDeRotulo(base);

  it("es una etiqueta completa con UTF-8 y la medida de la ZD421", () => {
    expect(zpl.startsWith("^XA")).toBe(true);
    expect(zpl.endsWith("^XZ")).toBe(true);
    expect(zpl).toContain("^CI28");
    expect(zpl).toContain(`^PW${ETIQUETA_ZEBRA.anchoDots}`);
    expect(zpl).toContain(`^LL${ETIQUETA_ZEBRA.largoDots}`);
    expect(zpl).toContain("^PQ1");
    expect(zpl.match(/\^XA/g)).toHaveLength(1);
    expect(zpl.match(/\^XZ/g)).toHaveLength(1);
  });

  it("trae todo el contenido del rótulo", () => {
    for (const t of [
      "MERCADERÍA DE EXPORTACIÓN",
      "EXPORTADOR",
      "CHEEK SA",
      "CUIT 30-67729108-3",
      "IMPORTADOR",
      "QUATRO & DOMENICO SL.",
      "ID FISCAL B12345678",
      "DESCRIPCIÓN DE LA MERCADERÍA",
      "PRENDAS DE VESTIR Y ACCESORIOS",
      "PAÍS DE DESTINO",
      "ESPAÑA",
      "PAÍS DE ORIGEN",
      "HECHO EN ARGENTINA",
      "KG BRUTOS",
      "18,40",
      "KG NETOS",
      "17,90",
      "BULTO",
      "3/10",
    ]) {
      expect(zpl).toContain(`^FD${t}^FS`);
    }
  });

  it("todos los campos de texto usan ^FH\\ y ^FB", () => {
    const campos = zpl.split("\n").filter((l) => l.includes("^FD"));
    expect(campos.length).toBeGreaterThan(0);
    for (const c of campos) {
      expect(c).toContain("^FH\\^FD");
      expect(c).toMatch(/\^FB\d+,\d+,0,C,0/);
    }
  });

  it("el número de bulto es lo más grande de la etiqueta", () => {
    const hBulto = altoDelCampo(zpl, "3/10");
    expect(Math.max(...altosDeFuente(zpl))).toBe(hBulto);
    expect(hBulto).toBeGreaterThanOrEqual(150);
  });

  it("escapa ^, ~ y \\ de los datos", () => {
    const z = zplDeRotulo({ ...base, importador: "A^B~C\\D SA" });
    expect(z).toContain("^FDA\\5EB\\7EC\\5CD SA^FS");
    expect(z).not.toContain("A^B");
  });

  it("textos largos achican la fuente sin bajar del mínimo", () => {
    const largo = "COMERCIALIZADORA INTERNACIONAL DE INDUMENTARIA Y ACCESORIOS DEL SUR SOCIEDAD ANONIMA";
    const corto = altoDelCampo(zpl, "QUATRO & DOMENICO SL.");
    const z = zplDeRotulo({ ...base, importador: largo });
    const h = altoDelCampo(z, largo);
    expect(h).toBeLessThan(corto);
    expect(h).toBeGreaterThanOrEqual(ALTO_MINIMO);
    const enorme = "X".repeat(300);
    expect(altoDelCampo(zplDeRotulo({ ...base, importador: enorme }), enorme)).toBe(ALTO_MINIMO);
  });

  it("ningún ^FO ni ^GB se sale de la etiqueta", () => {
    const z = zplDeRotulo({ ...base, numero: 999, total: 999, importador: "Y".repeat(200) });
    const lineas = z.split("\n");
    for (const l of lineas) {
      const fo = /\^FO(\d+),(\d+)/.exec(l);
      if (!fo) continue;
      const x = Number(fo[1]);
      const y = Number(fo[2]);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(ETIQUETA_ZEBRA.anchoDots);
      expect(y).toBeLessThan(ETIQUETA_ZEBRA.largoDots);
      const gb = /\^GB(\d+),(\d+),/.exec(l);
      if (gb) {
        expect(x + Number(gb[1])).toBeLessThanOrEqual(ETIQUETA_ZEBRA.anchoDots);
        expect(y + Number(gb[2])).toBeLessThanOrEqual(ETIQUETA_ZEBRA.largoDots);
      }
      const fb = /\^FB(\d+),(\d+),/.exec(l);
      const a0 = /\^A0N,(\d+),/.exec(l);
      if (fb && a0) {
        expect(x + Number(fb[1])).toBeLessThanOrEqual(ETIQUETA_ZEBRA.anchoDots);
        expect(y + Number(fb[2]) * Number(a0[1])).toBeLessThanOrEqual(ETIQUETA_ZEBRA.largoDots);
      }
    }
  });
});

describe("zplDeRotulos", () => {
  it("una etiqueta por rótulo, en orden", () => {
    const rotulos = Array.from({ length: 5 }, (_, i) => ({ ...base, numero: i + 1, total: 5 }));
    const zpls = zplDeRotulos(rotulos);
    expect(zpls).toHaveLength(5);
    zpls.forEach((z, i) => expect(z).toContain(`^FD${i + 1}/5^FS`));
  });

  it("sin rótulos, sin etiquetas", () => {
    expect(zplDeRotulos([])).toEqual([]);
  });
});
