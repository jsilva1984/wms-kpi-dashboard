import { beforeAll, describe, expect, it } from "vitest";

import { escribirXlsx, type Celda } from "@/lib/productividad/escribirXlsx";
import type { ClienteExportacion } from "@/schemas/exportaciones/exportaciones";

import { generarPdfRotulos } from "./pdfRotulos";
import { COLUMNAS_DETALLE, COLUMNAS_RESUMEN, procesarHojasPl, TARA_CAJA_G, type HojaCruda, type ResultadoPl } from "./pl";
import { procesarExcelPl } from "./plExcel";
import { armarRotulos, formatoKg2, MAX_BULTOS, nombreArchivoRotulos, ORIGENES_MERCADERIA } from "./rotulos";

const uruguay: ClienteExportacion = {
  pais: "UY",
  codigo: "1",
  razonSocial: "ALTAMI S.A.S.",
  idFiscal: "55-00000001-8",
  direccion: "CALLE 1",
  ciudad: "MONTEVIDEO",
  paisNombre: "Uruguay",
  actualizadoEn: null,
};

const espana: ClienteExportacion = {
  pais: "ES",
  codigo: "418084",
  razonSocial: "QUATRO & DOMENICO SL.",
  idFiscal: "B12345678",
  direccion: "PASEO TAULAT, 283, 4° 1°",
  ciudad: "Barcelona",
  paisNombre: "España",
  actualizadoEn: "2026-12-17T21:00:00.000Z",
};

const hojasPl = (resumen: Celda[][]): HojaCruda[] => [
  { nombre: "Resumen", filas: [[...COLUMNAS_RESUMEN], ...resumen] },
  {
    nombre: "Detalle",
    filas: [[...COLUMNAS_DETALLE], ...resumen.map((f) => [f[1], "V1", "REMERA", "01", "M", f[2], "Indumentaria"])],
  },
];

/** Excel real en memoria, para pasar por el mismo lector que usa la pantalla. */
const excelPl = async (resumen: Celda[][]): Promise<ArrayBuffer> => {
  const bytes = await escribirXlsx(hojasPl(resumen).map((h) => ({ nombre: h.nombre, filas: h.filas as readonly (readonly Celda[])[] })));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};

describe("formatoKg2", () => {
  it("usa coma decimal y 2 decimales", () => {
    expect(formatoKg2(18400)).toBe("18,40");
    expect(formatoKg2(17400)).toBe("17,40");
    expect(formatoKg2(1850)).toBe("1,85");
    expect(formatoKg2(9005)).toBe("9,01");
    expect(formatoKg2(0)).toBe("0,00");
  });
});

describe("armarRotulos", () => {
  // Cajas desordenadas y con un salto de número (1, 2, 5) a propósito.
  let pl: ResultadoPl;
  beforeAll(async () => {
    pl = await procesarExcelPl(
      await excelPl([
        [2, "PA2", 5, "17,25"],
        [1, "PA1", 6, 18.4],
        [5, "PA5", 3, 2.1],
      ]),
    );
  });

  it("arma un rótulo por caja del PL, numerado 1/N a N/N en orden de caja, con sus kilos", () => {
    const r = armarRotulos({ pl, cliente: uruguay, origen: "nacional" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rotulos.map((x) => `${x.numero}/${x.total}`)).toEqual(["1/3", "2/3", "3/3"]);
    expect(r.rotulos.map((x) => [x.kgBrutos, x.kgNetos])).toEqual([
      ["18,40", "17,40"],
      ["17,25", "16,25"],
      ["2,10", "1,10"],
    ]);
    expect(r.rotulos[0]).toEqual({
      exportador: "CHEEK SA",
      cuitExportador: "30-67729108-3",
      importador: "ALTAMI S.A.S.",
      idFiscalImportador: "55-00000001-8",
      descripcion: "PRENDAS DE VESTIR Y ACCESORIOS",
      destino: "URUGUAY",
      origen: "HECHO EN ARGENTINA",
      kgBrutos: "18,40",
      kgNetos: "17,40",
      numero: 1,
      total: 3,
    });
    expect(Object.keys(r.rotulos[0])).not.toContain("factura");
  });

  it("España usa el mismo formato: importador, ID fiscal y destino salen de su cliente", () => {
    const r = armarRotulos({ pl, cliente: espana, origen: "importado" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rotulos[1]).toEqual({
      exportador: "CHEEK SA",
      cuitExportador: "30-67729108-3",
      importador: "QUATRO & DOMENICO SL.",
      idFiscalImportador: "B12345678",
      descripcion: "PRENDAS DE VESTIR Y ACCESORIOS",
      destino: "ESPAÑA",
      origen: "HECHO EN CHINA",
      kgBrutos: "17,25",
      kgNetos: "16,25",
      numero: 2,
      total: 3,
    });
  });

  it("limpia espacios de más en los datos del cliente", () => {
    const r = armarRotulos({ pl, cliente: { ...espana, razonSocial: "  QUATRO   &  DOMENICO SL. ", idFiscal: " B12345678 " }, origen: "nacional" });
    expect(r.ok && [r.rotulos[0].importador, r.rotulos[0].idFiscalImportador]).toEqual(["QUATRO & DOMENICO SL.", "B12345678"]);
  });

  it("no arma rótulos si el cliente no tiene ID fiscal, y dice qué falta y dónde cargarlo", () => {
    const r = armarRotulos({ pl, cliente: { ...espana, idFiscal: "  " }, origen: "nacional" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores).toEqual(["Completá los datos del cliente de España en Exportaciones → Clientes (falta el ID fiscal)."]);
  });

  it("lista todos los campos que faltan del cliente", () => {
    const r = armarRotulos({ pl, cliente: { ...uruguay, codigo: "", direccion: "" }, origen: "nacional" });
    expect(!r.ok && r.errores).toEqual([
      "Completá los datos del cliente de Uruguay en Exportaciones → Clientes (falta el código y la dirección).",
    ]);
  });

  it("pide el país si no hay cliente", () => {
    const r = armarRotulos({ pl, cliente: null, origen: "nacional" });
    expect(!r.ok && r.errores).toHaveLength(1);
    expect(!r.ok && r.errores[0]).toContain("país de destino");
  });

  it("el neto es el mismo del PL: bruto menos la tara de 1 kg", () => {
    const r = armarRotulos({ pl, cliente: uruguay, origen: "nacional" });
    if (!r.ok) throw new Error("datos inválidos");
    const cajas = [...pl.cajas].sort((a, b) => a.numero - b.numero);
    r.rotulos.forEach((x, i) => {
      expect(cajas[i].pesoBrutoG - cajas[i].pesoNetoG).toBe(TARA_CAJA_G);
      expect(x.kgNetos).toBe(formatoKg2(cajas[i].pesoNetoG));
    });
  });

  it("el origen depende del selector Nacional / Importado", () => {
    const nac = armarRotulos({ pl, cliente: uruguay, origen: "nacional" });
    const imp = armarRotulos({ pl, cliente: uruguay, origen: "importado" });
    expect(nac.ok && nac.rotulos.every((x) => x.origen === ORIGENES_MERCADERIA.nacional.texto)).toBe(true);
    expect(imp.ok && imp.rotulos.every((x) => x.origen === "HECHO EN CHINA")).toBe(true);
    const sin = armarRotulos({ pl, cliente: uruguay, origen: null });
    expect(!sin.ok && sin.errores).toEqual(["Elegí si la mercadería es Nacional o Importada."]);
  });

  it("pide el Excel si todavía no se subió", () => {
    const r = armarRotulos({ pl: null, cliente: uruguay, origen: "nacional" });
    expect(!r.ok && r.errores[0]).toContain("Subí el Excel del PL");
  });

  it("junta todos los errores: sin Excel, sin cliente y sin origen", () => {
    const r = armarRotulos({ pl: undefined, cliente: undefined, origen: undefined });
    expect(!r.ok && r.errores).toHaveLength(3);
  });

  it("no arma rótulos si una caja no tiene peso", async () => {
    const conHueco = await procesarExcelPl(
      await excelPl([
        [1, "PA1", 6, 18.4],
        [2, "PA2", 5, ""],
      ]),
    );
    const r = armarRotulos({ pl: conHueco, cliente: uruguay, origen: "nacional" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores.join(" ")).toContain("sin peso bruto");
  });

  it("no arma rótulos si el Excel no trae la columna de peso", () => {
    const hojas = hojasPl([[1, "PA1", 6, 18.4]]);
    const sinPeso: HojaCruda[] = [{ nombre: hojas[0].nombre, filas: hojas[0].filas.map((f) => f.slice(0, 3)) }, hojas[1]];
    const r = armarRotulos({ pl: procesarHojasPl(sinPeso), cliente: uruguay, origen: "nacional" });
    expect(!r.ok && r.errores.join(" ")).toContain("“Peso Bruto”");
  });

  it("no arma rótulos con un peso en gramos (neto cero o negativo)", async () => {
    const r = armarRotulos({ pl: await procesarExcelPl(await excelPl([[1, "PA1", 6, 0.9]])), cliente: uruguay, origen: "nacional" });
    expect(!r.ok && r.errores.join(" ")).toContain("1 kg o menos");
  });

  it("un archivo corrupto da un error claro y no rótulos", async () => {
    const basura = new TextEncoder().encode("esto no es un excel \u0000\u0001\u0002");
    const pl2 = await procesarExcelPl(basura.buffer.slice(0) as ArrayBuffer);
    const r = armarRotulos({ pl: pl2, cliente: uruguay, origen: "importado" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores.join(" ")).toMatch(/no es un Excel válido|Falta la hoja/);
  });

  it("rechaza más de MAX_BULTOS cajas", () => {
    const resumen = Array.from({ length: MAX_BULTOS + 1 }, (_, i): Celda[] => [i + 1, `PA${i + 1}`, 1, 2]);
    const r = armarRotulos({ pl: procesarHojasPl(hojasPl(resumen)), cliente: uruguay, origen: "nacional" });
    expect(!r.ok && r.errores).toEqual([`El PL tiene ${MAX_BULTOS + 1} cajas: el máximo es ${MAX_BULTOS} por PDF.`]);
  });

  it("genera una página A4 horizontal por bulto y no genera un PDF vacío", () => {
    const r = armarRotulos({ pl, cliente: espana, origen: "importado" });
    if (!r.ok) throw new Error("datos inválidos");
    const doc = generarPdfRotulos(r.rotulos);
    expect(doc.getNumberOfPages()).toBe(3);
    expect(Math.round(doc.internal.pageSize.width)).toBe(297);
    expect(Math.round(doc.internal.pageSize.height)).toBe(210);
    expect(doc.output("arraybuffer").byteLength).toBeGreaterThan(1000);
    expect(() => generarPdfRotulos([])).toThrow("No hay rótulos para generar.");
  });

  it("una razón social muy larga no rompe el PDF (el texto se achica)", () => {
    const r = armarRotulos({ pl, cliente: { ...espana, razonSocial: "X".repeat(120) }, origen: "nacional" });
    if (!r.ok) throw new Error("datos inválidos");
    expect(() => generarPdfRotulos(r.rotulos)).not.toThrow();
  });
});

describe("nombreArchivoRotulos", () => {
  it("nombra el archivo según el país y el Excel subido", () => {
    expect(nombreArchivoRotulos("Uruguay", "PL Montevideo 12.xlsx")).toBe("Rotulos_Uruguay_PL_Montevideo_12.pdf");
    expect(nombreArchivoRotulos("España", "Envío 3/12.xlsx")).toBe("Rotulos_Espana_Envio_3-12.pdf");
    expect(nombreArchivoRotulos("Uruguay", ".xlsx")).toBe("Rotulos_Uruguay_PL.pdf");
  });
});
