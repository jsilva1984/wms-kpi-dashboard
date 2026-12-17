import { jsPDF } from "jspdf";

import type { RotuloExportacion } from "./rotulos";

// PDF de rótulos: A4 horizontal, el rótulo ocupa toda la hoja, una página por bulto. Un solo
// formato para todos los países (el de Uruguay del Panel Logístico). Todo en negro y sin
// rellenos: los requisitos piden la letra de un solo color y sin resaltados.
// Filas: leyenda, exportador | importador, descripción, destino, origen y peso | bulto.

const ANCHO = 297;
const ALTO = 210;
const MARGEN = 6;
const PT_A_MM = 0.3528;
// Proporción de cada fila sobre el alto del rótulo.
const FILAS = [13, 25, 15, 13, 13, 33];

/**
 * Escribe el texto centrado en (x, y) con el tamaño más grande que entre en `anchoMax` sin pasar
 * `tamMax` pt. Así una razón social larga se achica en vez de salirse del recuadro.
 */
function textoAjustado(
  doc: jsPDF,
  texto: string,
  x: number,
  y: number,
  anchoMax: number,
  tamMax: number,
  align: "center" | "left" = "center",
) {
  doc.setFontSize(100);
  const ancho100 = doc.getTextWidth(texto);
  const tam = ancho100 > 0 ? Math.min(tamMax, (100 * anchoMax) / ancho100) : tamMax;
  doc.setFontSize(tam);
  // "middle" centra la caja del texto; las mayúsculas quedan visualmente un poco altas, se compensa.
  doc.text(texto, x, y + tam * PT_A_MM * 0.06, { align, baseline: "middle" });
}

function dibujarRotulo(doc: jsPDF, r: RotuloExportacion) {
  const x0 = MARGEN;
  const y0 = MARGEN;
  const ancho = ANCHO - 2 * MARGEN;
  const alto = ALTO - 2 * MARGEN;
  const total = FILAS.reduce((a, b) => a + b, 0);
  const altos = FILAS.map((f) => (alto * f) / total);
  const ys = altos.reduce<number[]>((acc, h, i) => [...acc, acc[i] + h], [y0]);
  const centroX = x0 + ancho / 2;
  const util = ancho - 10;
  const en = (fila: number, fraccion: number) => ys[fila] + altos[fila] * fraccion;

  doc.setDrawColor(0);
  doc.setLineWidth(0.5);
  for (let i = 1; i < FILAS.length; i++) doc.line(x0, ys[i], x0 + ancho, ys[i]);
  doc.line(centroX, ys[1], centroX, ys[2]);
  const xBulto = x0 + ancho * 0.56;
  doc.line(xBulto, ys[5], xBulto, ys[6]);
  doc.setLineWidth(0.8);
  doc.rect(x0, y0, ancho, alto);

  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  textoAjustado(doc, "MERCADERÍA DE EXPORTACIÓN", centroX, en(0, 0.5), util, 46);

  // El exportador lleva CUIT (es argentino); el importador, el ID fiscal de su país.
  const medioCol = ancho / 2 - 10;
  const partes: [number, string, string, string][] = [
    [x0 + ancho / 4, "EXPORTADOR", r.exportador, `CUIT ${r.cuitExportador}`],
    [x0 + (ancho * 3) / 4, "IMPORTADOR", r.importador, `ID FISCAL ${r.idFiscalImportador}`],
  ];
  for (const [cx, titulo, nombre, fiscal] of partes) {
    textoAjustado(doc, titulo, cx, en(1, 0.2), medioCol, 15);
    textoAjustado(doc, nombre, cx, en(1, 0.52), medioCol, 36);
    textoAjustado(doc, fiscal, cx, en(1, 0.82), medioCol, 26);
  }

  const etiquetaYValor = (fila: number, etiqueta: string, valor: string) => {
    textoAjustado(doc, etiqueta, centroX, en(fila, 0.26), util, 13);
    textoAjustado(doc, valor, centroX, en(fila, 0.66), util, 30);
  };
  etiquetaYValor(2, "DESCRIPCIÓN DE LA MERCADERÍA", r.descripcion);
  etiquetaYValor(3, "PAÍS DE DESTINO", r.destino);
  etiquetaYValor(4, "PAÍS DE ORIGEN", r.origen);

  const anchoPeso = xBulto - x0 - 10;
  textoAjustado(doc, "PESO DE ESTE BULTO", x0 + 5, en(5, 0.18), anchoPeso, 18, "left");
  textoAjustado(doc, `KG BRUTOS: ${r.kgBrutos}`, x0 + 5, en(5, 0.48), anchoPeso, 36, "left");
  textoAjustado(doc, `KG NETOS: ${r.kgNetos}`, x0 + 5, en(5, 0.78), anchoPeso, 36, "left");

  const anchoBulto = x0 + ancho - xBulto;
  textoAjustado(doc, "BULTO", xBulto + 5, en(5, 0.18), anchoBulto - 10, 18, "left");
  textoAjustado(doc, `${r.numero}/${r.total}`, xBulto + anchoBulto / 2, en(5, 0.6), anchoBulto - 14, 120);
}

export function generarPdfRotulos(rotulos: readonly RotuloExportacion[]): jsPDF {
  if (!rotulos.length) throw new Error("No hay rótulos para generar.");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  rotulos.forEach((r, i) => {
    if (i > 0) doc.addPage("a4", "landscape");
    dibujarRotulo(doc, r);
  });
  return doc;
}
