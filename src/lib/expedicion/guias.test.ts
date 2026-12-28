import { degrees, PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { codigoDeCliente, faltaPacking, filasDeGuias, formPdf, GuiasCabWmsSchema, parsearPacking, unirPdfs } from "./guias";

const cruda = {
  despacho_cab_id: 900,
  guia: 12345,
  tipo: "PROPIO",
  cliente_nombre: " 1497 DISTRITO ARCOS ",
  transporte_nombre: "ANDREANI",
  estado_nombre: "DP_COT_OK",
  cajas: 3,
  unidades: 40,
  fecha_creacion: "2026-12-28T14:00:00.000+00:00",
};

describe("GuiasCabWmsSchema", () => {
  it("toma solo los campos usados y tolera textos y cantidades nulos", () => {
    const [g] = GuiasCabWmsSchema.parse([
      { ...cruda, tipo: null, cliente_nombre: null, transporte_nombre: null, estado_nombre: null, cajas: null, unidades: null, otro: "x" },
    ]);
    expect(g).toEqual({
      despacho_cab_id: 900,
      guia: 12345,
      tipo: null,
      cliente_nombre: null,
      transporte_nombre: null,
      estado_nombre: null,
      cajas: 0,
      unidades: 0,
      fecha_creacion: cruda.fecha_creacion,
    });
  });

  it("rechaza una fecha sin zona y una guía sin id", () => {
    expect(GuiasCabWmsSchema.safeParse([{ ...cruda, fecha_creacion: "2026-12-28T14:00:00" }]).success).toBe(false);
    expect(GuiasCabWmsSchema.safeParse([{ ...cruda, despacho_cab_id: null }]).success).toBe(false);
  });
});

describe("filasDeGuias", () => {
  it("mapea a la fila de la RPC", () => {
    expect(filasDeGuias(GuiasCabWmsSchema.parse([cruda]))).toEqual([
      {
        cab_id: 900,
        numero: 12345,
        tipo: "PROPIO",
        cliente: "1497 DISTRITO ARCOS",
        cliente_codigo: "1497",
        transporte: "ANDREANI",
        estado: "DP_COT_OK",
        cajas: 3,
        unidades: 40,
        creada_en: cruda.fecha_creacion,
      },
    ]);
  });

  it("excluye ECOM sin importar mayúsculas", () => {
    const filas = filasDeGuias(GuiasCabWmsSchema.parse([{ ...cruda, tipo: "ECOM" }, { ...cruda, tipo: "Ecom" }, { ...cruda, tipo: "Cliente" }]));
    expect(filas.map((f) => f.tipo)).toEqual(["CLIENTE"]);
  });

  it("completa los textos obligatorios que vienen nulos", () => {
    const [f] = filasDeGuias(GuiasCabWmsSchema.parse([{ ...cruda, tipo: null, cliente_nombre: null, estado_nombre: null }]));
    expect(f).toMatchObject({ tipo: "SIN TIPO", cliente: "SIN CLIENTE", cliente_codigo: null, estado: "SIN ESTADO" });
  });
});

describe("codigoDeCliente", () => {
  it("toma solo un número inicial completo", () => {
    expect(codigoDeCliente("  1497 DISTRITO")).toBe("1497");
    expect(codigoDeCliente("1497")).toBe("1497");
    expect(codigoDeCliente("3M ARGENTINA")).toBeNull();
    expect(codigoDeCliente("LOCAL 12")).toBeNull();
    expect(codigoDeCliente("")).toBeNull();
  });
});

describe("parsearPacking", () => {
  const encabezado = "Guia; Cliente cc; Caja; Remito; Sku; Descripcion; Cant; SkuCant";

  it("ignora el encabezado y las líneas incompletas, recorta y no repite pares", () => {
    const csv = [
      `\uFEFF${encabezado}`,
      "1; 1497; DP001 ; R1; SKU1 ; Remera; 2; 2",
      "1; 1497; DP001; R1; SKU1; Remera; 1; 1",
      "1; 1497; DP001; R1; SKU2; Bolsa; 1; 1",
      "1; 1497; DP002; R1; SKU1; Remera; 1; 1",
      "1; 1497; ; R1; SKU3; Sin caja; 1; 1",
      "1; 1497; DP003; R1; ; Sin sku; 1; 1",
      "",
    ].join("\r\n");
    expect(parsearPacking(csv)).toEqual([
      { caja: "DP001", sku: "SKU1" },
      { caja: "DP001", sku: "SKU2" },
      { caja: "DP002", sku: "SKU1" },
    ]);
  });

  it("sin filas devuelve vacío", () => {
    expect(parsearPacking("")).toEqual([]);
    expect(parsearPacking(encabezado)).toEqual([]);
  });
});

describe("formPdf", () => {
  it("arma el formulario con la impresora vacía", () => {
    expect(formPdf(900, 2).toString()).toBe("cantidad=2&despachos=900&impresora_id=");
  });
});

describe("faltaPacking", () => {
  it("solo PROPIO con cajas y sin leer (o con otra cantidad)", () => {
    expect(faltaPacking({ tipo: "PROPIO", cajas: 3, packing_cajas: null })).toBe(true);
    expect(faltaPacking({ tipo: "PROPIO", cajas: 3, packing_cajas: 2 })).toBe(true);
    expect(faltaPacking({ tipo: "PROPIO", cajas: 3, packing_cajas: 3 })).toBe(false);
    expect(faltaPacking({ tipo: "PROPIO", cajas: 0, packing_cajas: null })).toBe(false);
    expect(faltaPacking({ tipo: "CLIENTE", cajas: 3, packing_cajas: null })).toBe(false);
  });
});

describe("unirPdfs", () => {
  /** PDF con una página por ancho; el ancho identifica a cada página. */
  async function pdf(anchos: number[], rotacion = 0): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    for (const ancho of anchos) doc.addPage([ancho, 500]).setRotation(degrees(rotacion));
    return doc.save();
  }

  it("copia todas las páginas en orden y conserva la rotación", async () => {
    const unido = await unirPdfs([await pdf([101, 102]), await pdf([201], 90), await pdf([301])]);
    const paginas = (await PDFDocument.load(unido)).getPages();
    expect(paginas.map((p) => p.getWidth())).toEqual([101, 102, 201, 301]);
    expect(paginas.map((p) => p.getRotation().angle)).toEqual([0, 0, 90, 0]);
  });

  it("falla si una parte no es un PDF", async () => {
    await expect(unirPdfs([new TextEncoder().encode("<html></html>")])).rejects.toThrow();
  });
});
