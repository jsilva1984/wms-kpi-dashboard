import { describe, expect, it } from "vitest";

import { parsearTabla } from "@/lib/maestros/parsearTabla";
import {
  desescaparXml,
  esXlsx,
  leerHoja,
  leerLibroXlsx,
  xlsxATexto,
  XlsxError,
} from "@/lib/maestros/leerXlsx";

/** Arma un ZIP mínimo (CRC en 0: el lector no lo verifica). `comprimir` usa deflate-raw. */
async function armarZip(archivos: Record<string, string>, comprimir = false): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let offset = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const nombreB = enc.encode(nombre);
    let datos = enc.encode(contenido);
    if (comprimir) {
      const s = new Blob([datos]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      datos = new Uint8Array(await new Response(s).arrayBuffer());
    }
    const metodo = comprimir ? 8 : 0;
    const local = new Uint8Array(30 + nombreB.length + datos.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, metodo, true);
    lv.setUint32(18, datos.length, true);
    lv.setUint16(26, nombreB.length, true);
    local.set(nombreB, 30);
    local.set(datos, 30 + nombreB.length);
    const central = new Uint8Array(46 + nombreB.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, metodo, true);
    cv.setUint32(20, datos.length, true);
    cv.setUint16(28, nombreB.length, true);
    cv.setUint32(42, offset, true);
    central.set(nombreB, 46);
    locales.push(local);
    centrales.push(central);
    offset += local.length;
  }
  const tamCentral = centrales.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(10, centrales.length, true);
  ev.setUint32(12, tamCentral, true);
  ev.setUint32(16, offset, true);
  const partes = [...locales, ...centrales, eocd];
  const total = new Uint8Array(partes.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of partes) {
    total.set(p, o);
    o += p.length;
  }
  return total.buffer;
}

const WORKBOOK =
  '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS =
  '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>';

describe("leerHoja", () => {
  it("lee celdas str, s, inlineStr, n y b respetando las columnas", () => {
    const xml =
      '<sheetData><row r="1"><c r="A1" t="str"><v>Codigo</v></c><c r="C1" t="s"><v>0</v></c></row>' +
      '<row r="2"><c r="A2" t="inlineStr"><is><r><t>10</t></r><r><t>01</t></r></is></c>' +
      '<c r="B2"><v>42</v></c><c r="C2" t="b"><v>1</v></c></row></sheetData>';
    expect(leerHoja(xml, ["Canal"])).toEqual([
      ["Codigo", "", "Canal"],
      ["1001", "42", "TRUE"],
    ]);
  });

  it("desescapa entidades XML", () => {
    expect(desescaparXml("A &amp; B &lt;x&gt; &#241;&#xE9;")).toBe("A & B <x> ñé");
  });
});

describe("xlsxATexto", () => {
  const hoja =
    '<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>Codigo</v></c><c r="B1" t="str"><v>Nombre</v></c>' +
    '<c r="C1" t="str"><v>Canal</v></c><c r="D1" t="str"><v>Borrado?</v></c></row>' +
    '<row r="2"><c r="A2" t="str"><v>1001</v></c><c r="B2" t="str"><v xml:space="preserve">ALTO PALERMO - TIENDA   </v></c>' +
    '<c r="C2" t="str"><v>PROPIO</v></c><c r="D2" t="str"><v>No</v></c></row>' +
    '<row r="3"><c r="A3" t="str"><v>0042</v></c><c r="B3" t="str"><v>Con "comillas"\tY tab</v></c>' +
    '<c r="C3" t="str"><v>CLIENTE</v></c><c r="D3" t="str"><v>Si</v></c></row></sheetData></worksheet>';

  it("lee un .xlsx sin compresión (bajada del WMS) y parsearTabla lo entiende", async () => {
    const zip = await armarZip({
      "xl/workbook.xml": WORKBOOK,
      "xl/_rels/workbook.xml.rels": RELS,
      "xl/worksheets/sheet1.xml": hoja,
    });
    const { encabezados, filas } = parsearTabla(await xlsxATexto(zip));
    expect(encabezados).toEqual(["codigo", "nombre", "canal", "borrado"]);
    expect(filas[0]).toMatchObject({ codigo: "1001", nombre: "ALTO PALERMO - TIENDA", canal: "PROPIO" });
    expect(filas[1]).toMatchObject({ codigo: "0042", nombre: 'Con "comillas"\tY tab', borrado: "Si" });
  });

  it("lee un .xlsx comprimido (deflate) con sharedStrings", async () => {
    const zip = await armarZip(
      {
        "xl/workbook.xml": WORKBOOK,
        "xl/_rels/workbook.xml.rels": RELS,
        "xl/sharedStrings.xml": "<sst><si><t>Codigo</t></si><si><t>Nombre</t></si><si><t>Centro</t></si></sst>",
        "xl/worksheets/sheet1.xml":
          '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
          '<row r="2"><c r="A2"><v>12</v></c><c r="B2" t="s"><v>2</v></c></row></sheetData></worksheet>',
      },
      true,
    );
    expect(await xlsxATexto(zip)).toBe("Codigo\tNombre\n12\tCentro");
  });

  it("rechaza archivos que no son ZIP", async () => {
    await expect(xlsxATexto(new TextEncoder().encode("codigo,nombre\n1,a").buffer)).rejects.toBeInstanceOf(
      XlsxError,
    );
  });
});

describe("leerLibroXlsx", () => {
  const hojaSimple = (celda: string) =>
    `<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>${celda}</v></c></row></sheetData></worksheet>`;

  it("lee todas las hojas en el orden del libro, con su nombre (atributos en cualquier orden)", async () => {
    const zip = await armarZip(
      {
        "xl/workbook.xml":
          '<workbook><sheets><sheet name="Grupo A" sheetId="1" r:id="rId2"/>' +
          '<sheet r:id="rId1" sheetId="2" name="Grupo C &amp; Shoes"/>' +
          '<sheet name="Grupo B" sheetId="3" r:id="rId3"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels":
          '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet2.xml"/>' +
          '<Relationship Target="/xl/worksheets/sheet1.xml" Type="x" Id="rId2"/>' +
          '<Relationship Id="rId3" Type="x" Target="worksheets/sheet3.xml"/>' +
          '<Relationship Id="rId4" Type="y" Target="styles.xml"/></Relationships>',
        "xl/sharedStrings.xml": "<sst><si><t>compartido</t></si></sst>",
        "xl/worksheets/sheet1.xml": hojaSimple("a"),
        "xl/worksheets/sheet2.xml": hojaSimple("c"),
        "xl/worksheets/sheet3.xml":
          '<worksheet><sheetData><row r="1"><c r="B1" t="s"><v>0</v></c></row></sheetData></worksheet>',
      },
      true,
    );
    expect(await leerLibroXlsx(zip)).toEqual([
      { nombre: "Grupo A", filas: [["a"]] },
      { nombre: "Grupo C & Shoes", filas: [["c"]] },
      { nombre: "Grupo B", filas: [["", "compartido"]] },
    ]);
  });

  it("sin workbook.xml usa las worksheets del ZIP", async () => {
    const zip = await armarZip({ "xl/worksheets/sheet1.xml": hojaSimple("x") });
    expect(await leerLibroXlsx(zip)).toEqual([{ nombre: "sheet1", filas: [["x"]] }]);
  });

  it("xlsxATexto sigue leyendo solo la primera hoja del libro", async () => {
    const zip = await armarZip({
      "xl/workbook.xml":
        '<workbook><sheets><sheet name="B" sheetId="1" r:id="rId2"/><sheet name="A" sheetId="2" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="x" Target="worksheets/sheet2.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": hojaSimple("primera del zip"),
      "xl/worksheets/sheet2.xml": hojaSimple("primera del libro"),
    });
    expect(await xlsxATexto(zip)).toBe("primera del libro");
  });

  it("rechaza un ZIP sin hojas", async () => {
    const zip = await armarZip({ "docProps/app.xml": "<x/>" });
    await expect(leerLibroXlsx(zip)).rejects.toBeInstanceOf(XlsxError);
  });
});

describe("esXlsx", () => {
  it("detecta por extensión o MIME", () => {
    expect(esXlsx({ name: "clientes_10122026.XLSX" })).toBe(true);
    expect(esXlsx({ name: "x.bin", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })).toBe(true);
    expect(esXlsx({ name: "clientes.csv", type: "text/csv" })).toBe(false);
  });
});
