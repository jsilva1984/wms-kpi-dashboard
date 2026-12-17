import { jsPDF } from "jspdf";
import { autoTable, type CellDef, type RowInput } from "jspdf-autotable";

import type { ClienteExportacion } from "@/schemas/exportaciones/exportaciones";

import { colorTalleLote, formatoCantidad, formatoKg, formatoVolumen, parsearVolumen, type ResultadoPl } from "./pl";

// PDF del Listado de Empaque con el mismo formato que el PL que Logística armaba a mano:
// encabezado de las tres marcas en cada página, bloque Cliente en la primera, una fila
// "Total Caja N" al cierre de cada caja, la fila TOTALES y el recuadro de conformidad al final.
// Se arma en el navegador (no hay datos que guardar): A4 vertical, medidas en mm.

const ANCHO = 210;
const ALTO = 297;
const MARGEN = 12;
const FIN_ENCABEZADO = 41;
const GRIS_TOTAL = 225;
const GRIS_TOTALES = 200;
const INTERLINEA_CLIENTE = 3.8;

function dibujarEncabezado(doc: jsPDF, pagina: number, nroInterno: string) {
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("CHEEKY", MARGEN, 15);
  doc.setFontSize(13);
  doc.text("COMO QUIERES", ANCHO / 2, 15, { align: "center" });
  doc.setFont("helvetica", "italic");
  doc.setFontSize(16);
  doc.text("AWADA", ANCHO - MARGEN, 15, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("CHEEK S.A.", MARGEN, 23);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("GRAL PACHECO 1920  C.P.:1611 - DON TORCUATO - BUENOS AIRES - Argentina", MARGEN, 27);
  doc.text("Tel.:(011) 4717-8600     - Fax.:(011) 4717-8686", MARGEN, 31);

  const xEtiqueta = ANCHO - MARGEN - 22;
  doc.text("Página:", xEtiqueta, 23, { align: "right" });
  doc.text(String(pagina), ANCHO - MARGEN, 23, { align: "right" });
  doc.text("Nro.Interno:", xEtiqueta, 27, { align: "right" });
  doc.text(nroInterno, ANCHO - MARGEN, 27, { align: "right" });

  doc.setFillColor(GRIS_TOTAL, GRIS_TOTAL, GRIS_TOTAL);
  doc.rect(MARGEN, 34, ANCHO - 2 * MARGEN, 5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("LISTADO DE EMPAQUE", ANCHO / 2, 37.5, { align: "center" });
}

/** Bloque Cliente (código y razón social, ID fiscal, dirección, ciudad, país). Devuelve dónde empieza la tabla. */
function dibujarCliente(doc: jsPDF, cliente: ClienteExportacion): number {
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.text("Cliente", MARGEN, 47);
  doc.setFont("helvetica", "normal");
  const idFiscal = cliente.idFiscal.trim();
  const lineas = [
    `${cliente.codigo}  ${cliente.razonSocial}`,
    ...(idFiscal ? [`ID FISCAL: ${idFiscal}`] : []),
    cliente.direccion,
    cliente.ciudad,
    cliente.paisNombre,
  ].map((l) => l.toUpperCase());
  lineas.forEach((l, i) => doc.text(l, MARGEN + 20, 47 + i * INTERLINEA_CLIENTE));
  return 47 + lineas.length * INTERLINEA_CLIENTE + 5;
}

export interface DatosPdfPl {
  resultado: ResultadoPl;
  cliente: ClienteExportacion;
  nroInterno: string;
  /** Volumen total del PL en m³ (dato que no sale del Excel): número mayor a 0. */
  volumenM3: number;
}

export function generarPdfPl({ resultado, cliente, nroInterno, volumenM3 }: DatosPdfPl): jsPDF {
  if (!resultado.cajas.length) throw new Error("No hay cajas para armar el PL.");
  if (!nroInterno.trim()) throw new Error("Falta el Nro. Interno.");
  const nro = nroInterno.trim();
  const volumen = parsearVolumen(volumenM3);
  if (volumen === null) throw new Error("Falta el volumen total (m³) o no es un número mayor a 0.");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  const celda = (contenido: string, colSpan = 1): CellDef => ({ content: contenido, colSpan });
  const cuerpo: RowInput[] = [];
  for (const caja of resultado.cajas) {
    caja.renglones.forEach((r, i) => {
      cuerpo.push([
        i === 0 ? String(caja.numero) : "",
        r.articulo,
        r.descripcion,
        colorTalleLote(r),
        formatoCantidad(r.unidades),
        r.unidadMedida,
        formatoKg(r.pesoNetoG),
        "",
      ]);
    });
    const fila: CellDef[] = [
      celda(`Total Caja ${caja.numero}`, 4),
      celda(formatoCantidad(caja.unidades)),
      // Sin unidad si la caja mezcla PAR y UN (ya se avisó al validar el Excel).
      celda(caja.unidadMedida ?? ""),
      celda(`${formatoKg(caja.pesoNetoG)} KG`),
      celda(`${formatoKg(caja.pesoBrutoG)} KG`),
    ];
    fila.forEach((c) => (c.styles = { fillColor: GRIS_TOTAL, fontStyle: "bold" }));
    cuerpo.push(fila);
  }
  const t = resultado.totales;
  const filaTotales: CellDef[] = [
    celda(`Total Cajas ${t.cajas}`, 2),
    celda("TOTALES", 2),
    celda(formatoCantidad(t.unidades)),
    // El PL completo puede juntar cajas de UN y de PAR: el total va sin unidad.
    celda(""),
    celda(`${formatoKg(t.pesoNetoG)} KG`),
    celda(`${formatoKg(t.pesoBrutoG)} KG`),
  ];
  filaTotales.forEach(
    (c) =>
      (c.styles = {
        fillColor: GRIS_TOTALES,
        fontStyle: "bold",
        fontSize: 8.5,
        cellPadding: { top: 1.4, bottom: 1.4, left: 1, right: 1 },
      }),
  );
  cuerpo.push(filaTotales);
  const indiceTotales = cuerpo.length - 1;

  const inicioTabla = dibujarCliente(doc, cliente);
  autoTable(doc, {
    head: [["Caja N°", "Modelo", "Descripción", "Color/Talle/Lote", "Cantidad", "Unidad", "Peso Neto", "Peso Bruto"]],
    body: cuerpo,
    startY: inicioTabla,
    margin: { top: FIN_ENCABEZADO + 3, left: MARGEN, right: MARGEN, bottom: 12 },
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 7.5,
      cellPadding: { top: 0.55, bottom: 0.55, left: 1, right: 1 },
      textColor: 0,
      overflow: "ellipsize",
    },
    headStyles: { fontStyle: "bold", fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 13, halign: "center" },
      1: { cellWidth: 21 },
      2: { cellWidth: 52 },
      3: { cellWidth: 27 },
      4: { cellWidth: 20, halign: "right" },
      5: { cellWidth: 13, halign: "left" },
      6: { cellWidth: 20, halign: "right" },
      7: { cellWidth: 20, halign: "right" },
    },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index >= 4) d.cell.styles.halign = d.column.index === 5 ? "left" : "right";
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "center";
      // "Total Caja N" y "Total Cajas N" van a la izquierda aunque caigan en la columna centrada.
      if (d.section === "body" && d.column.index === 0 && d.cell.colSpan > 1) d.cell.styles.halign = "left";
    },
    didDrawCell: (d) => {
      // Líneas de la tabla del modelo: arriba y abajo del encabezado, y una línea gruesa
      // arriba de la fila TOTALES.
      if (d.section === "head") {
        doc.setDrawColor(120);
        doc.setLineWidth(0.25);
        doc.line(d.cell.x, d.cell.y, d.cell.x + d.cell.width, d.cell.y);
        doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      }
      if (d.section === "body" && d.row.index === indiceTotales) {
        doc.setDrawColor(0);
        doc.setLineWidth(0.6);
        doc.line(d.cell.x, d.cell.y, d.cell.x + d.cell.width, d.cell.y);
        doc.setLineWidth(0.25);
        doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      }
    },
    didDrawPage: (d) => dibujarEncabezado(doc, d.pageNumber, nro),
  });

  // Volumen total y recuadro de conformidad (lo completa a mano quien controla la carga):
  // van juntos, así que si no entran los dos pasan a la página siguiente.
  const finTabla = (doc as unknown as { lastAutoTable?: { finalY?: number } | false }).lastAutoTable;
  const yFinTabla = (finTabla && finTabla.finalY) || inicioTabla;
  const altoRecuadro = 9;
  let yVolumen = yFinTabla + 7;
  if (yVolumen + 8 + altoRecuadro > ALTO - 12) {
    doc.addPage();
    dibujarEncabezado(doc, doc.getNumberOfPages(), nro);
    yVolumen = FIN_ENCABEZADO + 10;
  }
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`VOLUMEN TOTAL: ${formatoVolumen(volumen)} m3`, MARGEN, yVolumen);
  const y = yVolumen + 8;
  const anchoEtiqueta = 72;
  const anchoVacio = 38;
  const x = (ANCHO - anchoEtiqueta - anchoVacio) / 2;
  doc.setDrawColor(0);
  doc.setLineWidth(0.3);
  doc.rect(x, y, anchoEtiqueta, altoRecuadro);
  doc.rect(x + anchoEtiqueta, y, anchoVacio, altoRecuadro);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("CANTIDAD DE UNIDADES CONFORME", x + 3, y + altoRecuadro / 2 + 1.2);
  return doc;
}
