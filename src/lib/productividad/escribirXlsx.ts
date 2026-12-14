/**
 * Generador mínimo de .xlsx sin dependencias (el proyecto descartó la librería `xlsx` de npm por
 * vulnerabilidades conocidas; el lector equivalente es src/lib/maestros/leerXlsx.ts).
 *
 * - Un .xlsx es un ZIP con XML. Las entradas se comprimen con `CompressionStream("deflate-raw")`
 *   (navegador y Node ≥ 18); si no está disponible, se guardan sin comprimir.
 * - Texto como inlineStr (sin sharedStrings), números tal cual y fechas como serial de Excel con
 *   formato dd/mm/yyyy. Anchos de columna y autofiltro opcionales.
 */

export type Celda = string | number | null | undefined | { fecha: string };
export type Hoja = {
  /** Nombre visible (se recorta a 31 caracteres y se quitan []:*?/\). */
  nombre: string;
  filas: readonly (readonly Celda[])[];
  /** Ancho de cada columna en caracteres (desde la A). */
  anchos?: readonly number[];
  /** Autofiltro sobre la primera fila. */
  autofiltro?: boolean;
};

const enc = new TextEncoder();

/* ---------------- XML ---------------- */

function escapar(s: string): string {
  return s
    // Caracteres de control no válidos en XML 1.0.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 0 → A, 25 → Z, 26 → AA. */
export function columna(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 'YYYY-MM-DD' → serial de Excel (días desde 1899-12-30). */
function serialFecha(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 864e5 + 25569;
}

function nombreHoja(nombre: string, usados: Set<string>): string {
  const base = nombre.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Hoja";
  let n = base;
  for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${base.slice(0, 28)} ${i}`;
  usados.add(n.toLowerCase());
  return n;
}

function xmlHoja(h: Hoja): string {
  const partes: string[] = [];
  partes.push(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
  );
  partes.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  if (h.anchos?.length) {
    partes.push("<cols>");
    h.anchos.forEach((w, i) => partes.push(`<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`));
    partes.push("</cols>");
  }
  partes.push("<sheetData>");
  h.filas.forEach((fila, r) => {
    const celdas: string[] = [];
    // Encabezado (fila 1) en negrita: estilo 2.
    const estiloTexto = r === 0 ? ' s="2"' : "";
    fila.forEach((v, c) => {
      if (v == null || v === "") return;
      const ref = columna(c) + (r + 1);
      if (typeof v === "number") {
        if (Number.isFinite(v)) celdas.push(`<c r="${ref}"${estiloTexto}><v>${v}</v></c>`);
      } else if (typeof v === "string") {
        celdas.push(`<c r="${ref}"${estiloTexto} t="inlineStr"><is><t xml:space="preserve">${escapar(v)}</t></is></c>`);
      } else {
        const s = serialFecha(v.fecha);
        if (s != null) celdas.push(`<c r="${ref}" s="1"><v>${s}</v></c>`);
      }
    });
    partes.push(`<row r="${r + 1}">${celdas.join("")}</row>`);
  });
  partes.push("</sheetData>");
  const ncols = Math.max(1, ...h.filas.map((f) => f.length));
  if (h.autofiltro && h.filas.length > 0) partes.push(`<autoFilter ref="A1:${columna(ncols - 1)}${h.filas.length}"/>`);
  partes.push("</worksheet>");
  return partes.join("");
}

const ESTILOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
  "</styleSheet>";

function archivosLibro(hojas: readonly Hoja[]): { nombre: string; datos: string }[] {
  const usados = new Set<string>();
  const nombres = hojas.map((h) => nombreHoja(h.nombre, usados));
  const definidos = hojas
    .map((h, i) => {
      if (!h.autofiltro || h.filas.length === 0) return "";
      const ncols = Math.max(1, ...h.filas.map((f) => f.length));
      const hoja = `'${(nombres[i] ?? "").replace(/'/g, "''")}'`;
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapar(hoja)}!$A$1:$${columna(ncols - 1)}$${h.filas.length}</definedName>`;
    })
    .join("");
  return [
    {
      nombre: "[Content_Types].xml",
      datos:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        hojas
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join("") +
        "</Types>",
    },
    {
      nombre: "_rels/.rels",
      datos:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    },
    {
      nombre: "xl/workbook.xml",
      datos:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        "<sheets>" +
        nombres.map((n, i) => `<sheet name="${escapar(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        "</sheets>" +
        (definidos ? `<definedNames>${definidos}</definedNames>` : "") +
        "</workbook>",
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      datos:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        hojas
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join("") +
        `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        "</Relationships>",
    },
    { nombre: "xl/styles.xml", datos: ESTILOS },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, datos: xmlHoja(h) })),
  ];
}

/* ---------------- ZIP ---------------- */

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = (TABLA_CRC[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([bytes.slice()]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function zip(archivos: { nombre: string; datos: string }[]): Promise<Uint8Array> {
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let offset = 0;
  for (const a of archivos) {
    const nombre = enc.encode(a.nombre);
    const crudo = enc.encode(a.datos);
    const comprimido = await deflate(crudo);
    const metodo = comprimido ? 8 : 0;
    const datos = comprimido ?? crudo;
    const crc = crc32(crudo);

    const local = new Uint8Array(30 + nombre.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // nombres en UTF-8
    lv.setUint16(8, metodo, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true); // 1980-01-01
    lv.setUint32(14, crc, true);
    lv.setUint32(18, datos.length, true);
    lv.setUint32(22, crudo.length, true);
    lv.setUint16(26, nombre.length, true);
    local.set(nombre, 30);

    const central = new Uint8Array(46 + nombre.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, metodo, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, datos.length, true);
    cv.setUint32(24, crudo.length, true);
    cv.setUint16(28, nombre.length, true);
    cv.setUint32(42, offset, true);
    central.set(nombre, 46);

    locales.push(local, datos);
    centrales.push(central);
    offset += local.length + datos.length;
  }
  const tamCentral = centrales.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const fv = new DataView(fin.buffer);
  fv.setUint32(0, 0x06054b50, true);
  fv.setUint16(8, archivos.length, true);
  fv.setUint16(10, archivos.length, true);
  fv.setUint32(12, tamCentral, true);
  fv.setUint32(16, offset, true);

  const total = new Uint8Array(offset + tamCentral + fin.length);
  let p = 0;
  for (const parte of [...locales, ...centrales, fin]) {
    total.set(parte, p);
    p += parte.length;
  }
  return total;
}

/** Arma el .xlsx completo en memoria. */
export async function escribirXlsx(hojas: readonly Hoja[]): Promise<Uint8Array> {
  return zip(archivosLibro(hojas));
}

/** Descarga un .xlsx en el navegador. */
export function descargarXlsx(bytes: Uint8Array, archivo: string): void {
  const blob = new Blob([bytes.slice()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
