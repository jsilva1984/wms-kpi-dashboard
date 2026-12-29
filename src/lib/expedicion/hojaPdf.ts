import type { jsPDF } from "jspdf";
import type { RowInput, UserOptions } from "jspdf-autotable";

import { totalesEnvios } from "@/lib/expedicion/hojas";
import { codigoHoja, type DetalleHojaResponse } from "@/schemas/expedicion/hojasRuta";

// PDF de la Hoja de Ruta, igual al papel del Panel. Se arma en el navegador: A4 vertical, blanco y negro, medidas en mm.

/* ---------------- Code128 (set B) ---------------- */

/** Anchos barra/espacio de los símbolos 0 a 105, en orden. */
const SIMBOLOS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232"
).split(" ");
const INICIO_B = 104;
const FIN = "2331112";

/** Anchos en módulos, alternando barra y espacio (empieza y termina en barra). Sin zona muda. */
export function modulosCode128(texto: string): number[] {
  if (!/^[\x20-\x7e]+$/.test(texto)) throw new Error("Code128: solo caracteres ASCII imprimibles.");
  const valores = [...texto].map((c) => c.charCodeAt(0) - 32);
  const control = valores.reduce((suma, v, i) => suma + v * (i + 1), INICIO_B) % 103;
  return [...[INICIO_B, ...valores, control].map((v) => SIMBOLOS[v]), FIN].join("").split("").map(Number);
}

/* ---------------- Página ---------------- */

const ANCHO = 210;
const ALTO = 297;
const MARGEN = 14;
/** Hasta dónde llega el contenido; abajo queda el número de página. */
const LIMITE = ALTO - 20;
const MARCO = 8;
const MODULO = 0.5;
const ZONA_MUDA = 10;
const ALTO_BARRAS = 14;
const ALTO_FILA = 7;
/** Subtotal, Total bultos y Devolución. */
const ALTO_TOTALES = 3 * ALTO_FILA;
const ESPACIO_FIRMA = 22;
const ALTO_CIERRE = ALTO_TOTALES + ESPACIO_FIRMA + 6;

/** Las fuentes estándar solo tienen Windows-1252: un carácter de afuera arruina todo el texto. */
const imprimible = (texto: string): string =>
  texto
    .normalize("NFC")
    .replace(/→/g, "->")
    .replace(/[^\n\x20-\x7e\xa0-\xff–—‘’“”•…€™]/g, "?");

const fechaCorta = (iso: string): string => iso.split("-").reverse().join("/");

function dibujarBarras(doc: jsPDF, codigo: string, y: number) {
  const modulos = modulosCode128(codigo);
  const total = modulos.reduce((a, b) => a + b, 0) + 2 * ZONA_MUDA;
  let x = (ANCHO - total * MODULO) / 2 + ZONA_MUDA * MODULO;
  doc.setFillColor(0, 0, 0);
  modulos.forEach((ancho, i) => {
    if (i % 2 === 0) doc.rect(x, y, ancho * MODULO, ALTO_BARRAS, "F");
    x += ancho * MODULO;
  });
}

/** Título, código de barras, local y fecha. Devuelve dónde empieza la tabla. */
function dibujarEncabezado(doc: jsPDF, { hoja }: DetalleHojaResponse): number {
  const centro = { align: "center" } as const;
  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setFont("helvetica", "bold").setFontSize(8);
  doc.text("GRUPO ALTATEX", ANCHO / 2, 16, centro);
  doc.setFontSize(18);
  doc.text("HOJA DE RUTA", ANCHO / 2, 24, centro);
  dibujarBarras(doc, codigoHoja(hoja.id), 28);
  doc.setFont("helvetica", "normal").setFontSize(10);
  doc.text(codigoHoja(hoja.id), ANCHO / 2, 46.5, centro);

  const y = 57;
  const xFecha = 150;
  doc.setFont("helvetica", "bold");
  doc.text("Local destino:", MARGEN, y);
  doc.text("Fecha:", xFecha, y);
  const xLocal = MARGEN + doc.getTextWidth("Local destino: ") + 1;
  const xValorFecha = xFecha + doc.getTextWidth("Fecha: ") + 1;
  doc.setFont("helvetica", "normal");
  const local = doc.splitTextToSize(
    imprimible(`${hoja.local.codigo} — ${hoja.local.nombre || "—"}`),
    xFecha - xLocal - 4,
  ) as string[];
  doc.text(local, xLocal, y);
  doc.text(fechaCorta(hoja.fecha), xValorFecha, y);

  const fin = y + (local.length - 1) * 4.1 + 4;
  doc.setLineWidth(0.2);
  doc.line(MARGEN, 51, ANCHO - MARGEN, 51);
  doc.line(MARGEN, fin, ANCHO - MARGEN, fin);
  return fin + 5;
}

function dibujarFirmas(doc: jsPDF, y: number) {
  const separacion = 10;
  const ancho = (ANCHO - 2 * MARGEN - 2 * separacion) / 3;
  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setLineWidth(0.2);
  doc.setFont("helvetica", "normal").setFontSize(9);
  ["Firma responsable expedición", "Firma transportista", "Firma responsable local/cliente"].forEach((firma, i) => {
    const x = MARGEN + i * (ancho + separacion);
    doc.line(x, y, x + ancho, y);
    doc.text(firma, x, y + 4.5);
  });
}

const TABLA: UserOptions = {
  theme: "grid",
  margin: { top: MARGEN, left: MARGEN, right: MARGEN, bottom: ALTO - LIMITE },
  rowPageBreak: "avoid",
  styles: {
    font: "helvetica",
    fontSize: 8.5,
    cellPadding: 1.5,
    minCellHeight: ALTO_FILA,
    valign: "middle",
    textColor: 0,
    fillColor: false,
    lineColor: 0,
    lineWidth: 0.2,
  },
  headStyles: { fontStyle: "bold", textColor: 0, fillColor: false, lineColor: 0, lineWidth: 0.2 },
  columnStyles: {
    0: { cellWidth: 18 },
    1: { cellWidth: 34 },
    2: { cellWidth: 38 },
    3: { cellWidth: 25 },
    4: { cellWidth: 18, halign: "center" },
    5: { cellWidth: 17, halign: "center" },
    6: { cellWidth: 32, halign: "center" },
  },
  didParseCell: (d) => {
    if (d.section === "head" && d.column.index >= 4) d.cell.styles.halign = "center";
  },
};

const finTabla = (doc: jsPDF): number => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

export async function armarPdfHoja(d: DetalleHojaResponse): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const { hoja, envios } = d;
  const destino = imprimible(`${hoja.local.codigo} — ${hoja.local.nombre || "—"}`);

  autoTable(doc, {
    ...TABLA,
    startY: dibujarEncabezado(doc, d),
    head: [["Tipo", "Origen", "Destino", "Referencia", "Producto", "Insumos", "Observaciones"]],
    body: envios.map((e): RowInput => [
      e.tipo === "interlocal" ? "Interlocal" : "Despacho",
      imprimible(e.origen),
      destino,
      imprimible(e.tipo === "interlocal" ? `Mov. ${e.referencia}` : e.referencia),
      String(e.producto),
      e.insumos > 0 ? String(e.insumos) : "—",
      imprimible(e.observaciones?.trim() || "—"),
    ]),
  });

  // Totales, devolución y firmas van siempre juntos.
  let y = finTabla(doc);
  if (y + ALTO_CIERRE > LIMITE) {
    doc.addPage();
    y = MARGEN;
  }
  const t = totalesEnvios(envios);
  const negrita = { fontStyle: "bold" } as const;
  const centrada = { fontStyle: "bold", halign: "center" } as const;
  autoTable(doc, {
    ...TABLA,
    startY: y,
    body: [
      [
        { content: "Subtotal", colSpan: 4, styles: negrita },
        { content: String(t.producto), styles: centrada },
        { content: String(t.insumos), styles: centrada },
        "",
      ],
      [{ content: "Total bultos", colSpan: 4, styles: negrita }, { content: String(t.bultos), colSpan: 2, styles: centrada }, ""],
      [{ content: "Devolución Local: a retirar ______________ bultos", colSpan: 7 }],
    ],
  });
  dibujarFirmas(doc, finTabla(doc) + ESPACIO_FIRMA);

  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.rect(MARCO, MARCO, ANCHO - 2 * MARCO, ALTO - 2 * MARCO);
    if (paginas > 1) {
      doc.setFont("helvetica", "normal").setFontSize(8);
      doc.text(`${codigoHoja(hoja.id)} · Página ${p} de ${paginas}`, ANCHO - MARGEN, ALTO - 12, { align: "right" });
    }
  }
  return doc.output("blob");
}
