import { describe, expect, it } from "vitest";

import {
  ALTO_TINTA,
  componerEtiqueta,
  hojasDe,
  listaDeTabla,
  maximoDeCopias,
  MAX_CARACTERES_BARRAS,
  medidasDots,
  partesDe,
  problemaDeCodigo,
  rectangulosDeBarras,
  rectangulosDeQr,
  renglonesDe,
  valoresDeColumna,
  zplDeModelo,
  type RenglonEtiqueta,
} from "@/lib/expedicion/generador";
import { matrizQr, MAX_CARACTERES_QR } from "@/lib/expedicion/qr";
import {
  AlineacionSchema,
  DatosModeloSchema,
  DisenoEtiquetaSchema,
  TamanoEtiquetaSchema,
  TamanoTextoSchema,
  TIPOS_CODIGO,
  type DatosLista,
  type DisenoEtiqueta,
} from "@/schemas/expedicion/generador";

const TODO = { valor: null, buscar: "" };
const serie = (desde: string, hasta: string, prefijo = "") => ({ origen: "serie" as const, prefijo, desde, hasta });
const diseno = (d: Partial<DisenoEtiqueta> = {}): DisenoEtiqueta => ({
  tamano: "10x6",
  codigo: "barras",
  titulo: "",
  texto: "mediano",
  alineacion: "centro",
  dosPorEtiqueta: false,
  ...d,
});
const lista: DatosLista = {
  origen: "lista",
  archivo: "ubicaciones.xlsx",
  columnas: ["Ubicación", "Zona", "Pasillo"],
  filas: [
    ["A-10-1", "Ropa", "10"],
    ["A-2-1", "Ropa", "2"],
    ["", "Calzado", "2"],
    ["B-2-7", "Calzado", "2"],
  ],
  columnaCodigo: 0,
  columnaSegunda: 1,
  columnaFiltro: 2,
};

describe("serie", () => {
  it("respeta los ceros de Desde", () => {
    const { renglones } = renglonesDe(serie("001", "190"), TODO);
    expect(renglones).toHaveLength(190);
    expect([renglones[0].codigo, renglones[9].codigo, renglones[189].codigo]).toEqual(["001", "010", "190"]);
    expect(renglonesDe(serie("8", "11", "P-"), TODO).renglones.map((r) => r.codigo)).toEqual(["P-8", "P-9", "P-10", "P-11"]);
  });
  it("valida el rango", () => {
    const ok = (d: string, h: string) => DatosModeloSchema.safeParse(serie(d, h)).success;
    expect(ok("001", "190")).toBe(true);
    expect(ok("5", "5")).toBe(true);
    expect(ok("10", "9")).toBe(false);
    expect(ok("A1", "A9")).toBe(false);
    expect(ok("", "9")).toBe(false);
    expect(ok("1", "")).toBe(false);
    expect(ok("1", "10000")).toBe(true);
    expect(ok("1", "10001")).toBe(false);
  });
});

describe("solo texto", () => {
  it("sin números imprime una etiqueta con el texto", () => {
    const datos = serie("", "", " DEVOLUCIONES ");
    expect(DatosModeloSchema.safeParse(datos).success).toBe(true);
    expect(renglonesDe(datos, TODO).renglones).toEqual([{ codigo: "DEVOLUCIONES", segunda: "" }]);
    expect(DatosModeloSchema.safeParse(serie("", "", " ")).error?.issues[0].message).toContain("Escribí un texto");
  });
  it("una etiqueta única admite hasta 500 copias en una sola parte", () => {
    expect([maximoDeCopias(1), maximoDeCopias(2)]).toEqual([500, 10]);
    expect(partesDe(1, 500)).toEqual([{ desde: 0, hasta: 1 }]);
  });
});

describe("lista", () => {
  it("filtra por columna y por texto, y cuenta las filas sin código", () => {
    expect(renglonesDe(lista, TODO)).toMatchObject({ sinCodigo: 1, renglones: { length: 3 } });
    expect(renglonesDe(lista, { valor: "2", buscar: "" })).toEqual({
      sinCodigo: 1,
      renglones: [
        { codigo: "A-2-1", segunda: "Ropa" },
        { codigo: "B-2-7", segunda: "Calzado" },
      ],
    });
    expect(renglonesDe(lista, { valor: null, buscar: " b-2 " }).renglones.map((r) => r.codigo)).toEqual(["B-2-7"]);
    expect(valoresDeColumna(lista.filas, 2)).toEqual(["2", "10"]);
  });
  it("arma la lista desde el Excel", () => {
    expect(listaDeTabla([[], ["Pos", "", ""], ["A 1 ", "", "x"], ["", "", ""], ["B1"]])).toEqual({
      columnas: ["Pos", "Columna 2"],
      filas: [
        ["A 1", "x"],
        ["B1", ""],
      ],
    });
    expect(() => listaDeTabla([["Pos"]])).toThrow("al menos una de datos");
    expect(() => listaDeTabla([["Pos"], ["x".repeat(91)]])).toThrow("fila 2");
    expect(() => listaDeTabla([["Pos"], ...Array.from({ length: 10_001 }, () => ["x"])])).toThrow("10.000");
  });
});

describe("hojas y partes", () => {
  it("dos por etiqueta solo en 10 × 15", () => {
    const { renglones } = renglonesDe(serie("1", "5"), TODO);
    expect(hojasDe(diseno({ tamano: "10x15", dosPorEtiqueta: true }), renglones).map((h) => h.length)).toEqual([2, 2, 1]);
    expect(hojasDe(diseno({ tamano: "10x6", dosPorEtiqueta: true }), renglones)).toHaveLength(5);
  });
  it("parte de a 500 contando copias", () => {
    expect(partesDe(500, 1)).toEqual([{ desde: 0, hasta: 500 }]);
    expect(partesDe(501, 1)).toEqual([{ desde: 0, hasta: 500 }, { desde: 500, hasta: 501 }]);
    expect(partesDe(200, 3)).toEqual([{ desde: 0, hasta: 166 }, { desde: 166, hasta: 200 }]);
    expect(partesDe(0, 1)).toEqual([]);
  });
});

describe("composición", () => {
  it("todo entra en la etiqueta y nada se pisa, en cualquier combinación", () => {
    const largos = [1, 8, 20, MAX_CARACTERES_BARRAS];
    for (const tamano of TamanoEtiquetaSchema.options)
      for (const codigo of TIPOS_CODIGO)
        for (const texto of TamanoTextoSchema.options)
          for (const [titulo, alineacion] of ["", "DEPÓSITO CENTRAL"].flatMap((t) => AlineacionSchema.options.map((a) => [t, a] as const)))
            for (const dosPorEtiqueta of [false, true])
              for (const largo of codigo === "qr" ? [...largos, MAX_CARACTERES_QR] : largos) {
                const d = diseno({ tamano, codigo, texto, titulo, alineacion, dosPorEtiqueta });
                const r: RenglonEtiqueta = { codigo: "W".repeat(largo), segunda: "Pasillo 12" };
                const { ancho, alto } = medidasDots(tamano);
                let fin = 0;
                for (const e of componerEtiqueta(d, [r, r])) {
                  if (e.tipo === "corte") continue;
                  const cajas =
                    e.tipo === "barras" ? rectangulosDeBarras(e) : e.tipo === "qr" ? rectangulosDeQr(e) : [e];
                  expect(e.y).toBeGreaterThanOrEqual(fin);
                  let [min, max] = [ancho, 0];
                  for (const c of cajas) {
                    min = Math.min(min, c.x);
                    max = Math.max(max, c.x + c.ancho);
                    fin = Math.max(fin, c.y + c.alto);
                  }
                  expect(min).toBeGreaterThanOrEqual(0);
                  expect(max).toBeLessThanOrEqual(ancho);
                  if (e.tipo === "barras") expect([e.modulo >= 2, e.alto >= 100]).toEqual([true, true]);
                  if (e.tipo === "qr") expect(e.modulo).toBeGreaterThanOrEqual(3);
                }
                expect(fin).toBeLessThanOrEqual(alto);
              }
  });
  it("lo que se ve queda en el medio a lo alto, con cualquier alineación", () => {
    for (const tamano of TamanoEtiquetaSchema.options)
      for (const codigo of TIPOS_CODIGO)
        for (const texto of TamanoTextoSchema.options)
          for (const alineacion of AlineacionSchema.options) {
            const es = componerEtiqueta(diseno({ tamano, codigo, texto, alineacion }), [{ codigo: "001", segunda: "" }]);
            const ultimo = es[es.length - 1];
            if (ultimo.tipo !== "texto") throw new Error("falta el texto");
            const arriba = es[0].y;
            const abajo = medidasDots(tamano).alto - (ultimo.y + ultimo.alto * ALTO_TINTA);
            expect(Math.abs(arriba - abajo)).toBeLessThanOrEqual(1);
          }
  });
  it("alinea texto y código a lo ancho, dejando la zona muda", () => {
    const x = (alineacion: DisenoEtiqueta["alineacion"]) => {
      const [barras] = componerEtiqueta(diseno({ alineacion }), [{ codigo: "001", segunda: "" }]);
      if (barras.tipo !== "barras") throw new Error("faltan las barras");
      const rs = rectangulosDeBarras(barras);
      const fin = rs[rs.length - 1];
      return { izquierda: barras.x, derecha: medidasDots("10x6").ancho - fin.x - fin.ancho };
    };
    expect(x("izquierda").izquierda).toBe(50);
    expect(x("derecha").derecha).toBe(50);
    expect(Math.abs(x("centro").izquierda - x("centro").derecha)).toBeLessThanOrEqual(1);
    const zpl = (a: DisenoEtiqueta["alineacion"]) => zplDeModelo(diseno({ alineacion: a }), [[{ codigo: "1", segunda: "" }]], 1)[0];
    expect([zpl("izquierda"), zpl("centro"), zpl("derecha")].map((z) => /\^FB735,1,0,(.)/.exec(z)?.[1])).toEqual(["L", "C", "R"]);
  });
  it("un modelo guardado sin alineación queda centrado", () => {
    const viejo = { tamano: "10x6", codigo: "ninguno", titulo: "", texto: "grande", dosPorEtiqueta: false };
    expect(DisenoEtiquetaSchema.parse(viejo).alineacion).toBe("centro");
  });
  it("rechaza lo que no entra en un código", () => {
    expect(problemaDeCodigo(diseno(), "A".repeat(MAX_CARACTERES_BARRAS))).toBeNull();
    expect(problemaDeCodigo(diseno(), "A".repeat(MAX_CARACTERES_BARRAS + 1))).toContain("Usá QR");
    expect(problemaDeCodigo(diseno({ codigo: "qr" }), "A".repeat(MAX_CARACTERES_QR + 1))).toContain("muy largo");
    expect(problemaDeCodigo(diseno(), "AÑO")).toContain("ñ");
    expect(problemaDeCodigo(diseno({ codigo: "ninguno" }), "AÑO")).toBeNull();
  });
});

describe("ZPL", () => {
  it("usa la medida elegida, una cadena por etiqueta y las copias en ^PQ", () => {
    const hojas = hojasDe(diseno(), renglonesDe(serie("001", "003"), TODO).renglones);
    const zpl = zplDeModelo(diseno({ titulo: "Año ^1" }), hojas, 2);
    expect(zpl).toHaveLength(3);
    expect(zpl[0]).toMatch(/^\^XA\n\^CI28\n\^PW799\n\^LL480\n/);
    expect(zpl[0]).toMatch(/\^PQ2\n\^XZ$/);
    expect(zpl[0]).toContain("^FD001^FS");
    expect(zpl[0]).not.toContain("Año ^1");
    expect(zplDeModelo(diseno({ tamano: "10x15" }), hojas, 1)[0]).toContain("^LL1199");
  });
  it("escapa el > solo dentro de las barras", () => {
    const zpl = zplDeModelo(diseno(), [[{ codigo: "A>B", segunda: "" }]], 1)[0];
    expect(zpl.match(/\^FDA>0B\^FS/g)).toHaveLength(1);
    expect(zpl.match(/\^FDA>B\^FS/g)).toHaveLength(1);
  });
});

/* Lector mínimo e independiente: deshace la máscara y el intercalado, y verifica la corrección por síndromes. */
function leerQr(m: boolean[][]): string {
  const n = m.length;
  const v = (n - 17) / 4;
  const reservado = (f: number, c: number) =>
    (f < 9 && c < 9) || (f < 9 && c >= n - 8) || (f >= n - 8 && c < 9) || f === 6 || c === 6 ||
    (v > 1 && Math.abs(f - (n - 7)) <= 2 && Math.abs(c - (n - 7)) <= 2);
  const bits: number[] = [];
  let sube = true;
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) {
      const f = sube ? n - 1 - i : i;
      for (const cc of [c, c - 1]) if (!reservado(f, cc)) bits.push(Number(m[f][cc] !== ((f + cc) % 2 === 0)));
    }
    sube = !sube;
  }
  const bytes = Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  const [datos, ecc, bloques] = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2]][v - 1];
  const mul = (a: number, b: number) => {
    let r = 0;
    for (; b; b >>= 1, a = a & 128 ? (a << 1) ^ 0x11d : a << 1) if (b & 1) r ^= a;
    return r;
  };
  const partes = Array.from({ length: bloques }, (_, b) =>
    Array.from({ length: datos + ecc }, (_, i) => bytes[i * bloques + b]),
  );
  for (const p of partes)
    for (let i = 0, raiz = 1; i < ecc; i++, raiz = mul(raiz, 2)) expect(p.reduce((s, x) => mul(s, raiz) ^ x, 0)).toBe(0);
  const flujo = partes.flatMap((p) => p.slice(0, datos)).map((b) => b.toString(2).padStart(8, "0")).join("");
  expect(flujo.slice(0, 4)).toBe("0100");
  const largo = parseInt(flujo.slice(4, 12), 2);
  return Array.from({ length: largo }, (_, i) => String.fromCharCode(parseInt(flujo.slice(12 + i * 8, 20 + i * 8), 2))).join("");
}

describe("QR", () => {
  it("se lee de vuelta en todos los largos", () => {
    for (let n = 1; n <= MAX_CARACTERES_QR; n++) {
      const texto = Array.from({ length: n }, (_, i) => String.fromCharCode(33 + ((i * 7 + n) % 90))).join("");
      expect(leerQr(matrizQr(texto))).toBe(texto);
    }
  });
  it("cambia de versión en el límite de cada una", () => {
    expect([1, 14, 15, 26, 27, 42, 43, 62].map((n) => matrizQr("x".repeat(n)).length)).toEqual([21, 21, 25, 25, 29, 29, 33, 33]);
    expect(() => matrizQr("x".repeat(63))).toThrow();
  });
  it("lleva los 15 bits de formato M/máscara 0 en las dos copias", () => {
    const m = matrizQr("A-01");
    const n = m.length;
    const una = [0, 1, 2, 3, 4, 5, 7].map((c) => m[8][c]).concat([m[8][8], m[7][8]], [5, 4, 3, 2, 1, 0].map((f) => m[f][8]));
    const otra = [1, 2, 3, 4, 5, 6, 7].map((i) => m[n - i][8]).concat([8, 7, 6, 5, 4, 3, 2, 1].map((i) => m[8][n - i]));
    const texto = (b: boolean[]) => b.map(Number).join("");
    expect([texto(una), texto(otra)]).toEqual(["101010000010010", "101010000010010"]);
    expect(m[n - 8][8]).toBe(true);
  });
});
