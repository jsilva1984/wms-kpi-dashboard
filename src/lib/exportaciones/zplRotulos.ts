import { ETIQUETA_ZEBRA } from "@/schemas/exportaciones/zebra";

import type { RotuloExportacion } from "./rotulos";

// ZPL de los rótulos de exportación para la Zebra ZD421 del CD (203 dpi, 832 × 1206 dots, vertical).
// Mismo contenido que el PDF (pdfRotulos.ts): leyenda, exportador, importador, descripción, destino,
// origen, kilos y N/T. Todo negro y sin rellenos (solo ^GB de contorno). Como el rótulo es vertical,
// exportador e importador van en filas separadas en vez de lado a lado, y el N/T ocupa todo el ancho.
// Los textos variables van en ^FB (bloque con ancho fijo) y se achican para entrar, con un mínimo legible.

const { anchoDots: ANCHO_ETIQUETA, largoDots: LARGO_ETIQUETA } = ETIQUETA_ZEBRA;

/** Margen exterior en dots (≈ 3 mm). */
const MARGEN = 24;
/** Margen interno de los textos respecto de las líneas. */
const PAD = 16;
const X0 = MARGEN;
const Y0 = MARGEN;
const ANCHO = ANCHO_ETIQUETA - 2 * MARGEN; // 784
const ALTO = LARGO_ETIQUETA - 2 * MARGEN; // 1158

/**
 * Alto de cada fila en dots, de arriba a abajo. La última (N/T) se queda con lo que sobra para que la
 * suma dé exacto el alto del recuadro.
 */
export const FILAS_ZPL = {
  leyenda: 70,
  exportador: 160,
  importador: 200,
  descripcion: 130,
  destino: 115,
  origen: 115,
  peso: 128,
} as const;
const ALTO_BULTO = ALTO - Object.values(FILAS_ZPL).reduce((a, b) => a + b, 0); // 240

/** Alto de las etiquetas chicas ("EXPORTADOR", "PAÍS DE DESTINO"…). */
const ALTO_ETIQUETA = 28;
/** Alto mínimo legible para un valor. */
export const ALTO_MINIMO = 30;
/** Ancho promedio de un carácter de ^A0 respecto de su alto (aproximación). */
export const ANCHO_POR_ALTO = 0.55;

/** Colapsa espacios (incluidos saltos de línea y tabs) y recorta. */
function limpiar(texto: string): string {
  return String(texto)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Escapa un texto para un campo con ^FH\ : `\` → \5C, `^` → \5E, `~` → \7E. Colapsa espacios.
 * La barra va primero para no re-escapar los escapes.
 */
export function escaparZpl(texto: string): string {
  return limpiar(texto).replace(/\\/g, "\\5C").replace(/\^/g, "\\5E").replace(/~/g, "\\7E");
}

/** Líneas que ocupa `texto` cortando por palabras con `porLinea` caracteres por línea. */
function lineasNecesarias(texto: string, porLinea: number): number {
  if (porLinea < 1) return Number.POSITIVE_INFINITY;
  const palabras = texto.split(" ").filter((p) => p.length > 0);
  let lineas = 1;
  let enLinea = 0;
  for (const p of palabras) {
    const necesita = enLinea === 0 ? p.length : enLinea + 1 + p.length;
    if (necesita <= porLinea) {
      enLinea = necesita;
      continue;
    }
    if (enLinea > 0) lineas++;
    // Palabra en línea nueva; si es más larga que la línea, ocupa varias.
    lineas += Math.ceil(p.length / porLinea) - 1;
    enLinea = p.length % porLinea || porLinea;
  }
  return lineas;
}

interface Ajuste {
  alto: number;
  lineas: number;
}

/**
 * El alto de fuente más grande (entre `min` y `max`) con el que `texto` entra en `lineas` líneas de
 * `anchoDots`, y además en `altoDisponible` dots de alto. Si no entra ni con el mínimo, devuelve el mínimo.
 */
function ajustarTexto(
  texto: string,
  anchoDots: number,
  lineas: number,
  max: number,
  min: number,
  altoDisponible: number = Number.POSITIVE_INFINITY,
): Ajuste {
  const limpio = limpiar(texto);
  const tope = Math.max(Math.floor(max), Math.floor(min));
  const piso = Math.floor(min);
  const maxLineas = Math.max(1, Math.floor(lineas));
  const usadas = (h: number) => lineasNecesarias(limpio, Math.floor(anchoDots / (ANCHO_POR_ALTO * h)));
  for (let h = tope; h >= piso; h--) {
    const n = usadas(h);
    if (n <= maxLineas && n * h <= altoDisponible) return { alto: h, lineas: n };
  }
  return { alto: piso, lineas: Math.max(1, Math.min(maxLineas, usadas(piso))) };
}

/**
 * Alto de fuente ^A0 (en dots) para que `texto` entre en `lineas` líneas de `anchoDots`, entre `min` y `max`.
 * Aproxima el ancho de cada carácter como 0,55 × alto. Nunca devuelve menos que `min`.
 */
export function altoDeFuente(texto: string, anchoDots: number, lineas: number, max: number, min: number): number {
  return ajustarTexto(texto, anchoDots, lineas, max, min).alto;
}

interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

interface OpcionesCampo {
  lineas: number;
  max: number;
  min: number;
}

/** Un campo de texto centrado (horizontal y verticalmente) dentro de la caja. */
function campo(texto: string, caja: Caja, { lineas, max, min }: OpcionesCampo): string {
  const tope = Math.min(max, caja.alto);
  const { alto: h, lineas: n } = ajustarTexto(texto, caja.ancho, lineas, tope, Math.min(min, tope), caja.alto);
  const y = caja.y + Math.max(0, Math.round((caja.alto - n * h) / 2));
  return `^FO${caja.x},${y}^A0N,${h},${h}^FB${caja.ancho},${n},0,C,0^FH\\^FD${escaparZpl(texto)}^FS`;
}

/** Etiqueta chica arriba de un valor. */
function etiqueta(texto: string, x: number, yFila: number, ancho: number): string {
  return campo(texto, { x, y: yFila + 10, ancho, alto: ALTO_ETIQUETA }, { lineas: 1, max: ALTO_ETIQUETA, min: 20 });
}

/** Caja del valor debajo de la etiqueta chica (deja 10 dots abajo). */
function cajaValor(x: number, yFila: number, ancho: number, altoFila: number): Caja {
  return { x, y: yFila + 44, ancho, alto: altoFila - 54 };
}

const lineaHorizontal = (y: number) => `^FO${X0},${y - 1}^GB${ANCHO},3,3^FS`;

/** ZPL de UN rótulo (una etiqueta física). */
export function zplDeRotulo(r: RotuloExportacion): string {
  const xT = X0 + PAD;
  const anchoT = ANCHO - 2 * PAD; // 752
  const f = FILAS_ZPL;
  const yLeyenda = Y0;
  const yExportador = yLeyenda + f.leyenda;
  const yImportador = yExportador + f.exportador;
  const yDescripcion = yImportador + f.importador;
  const yDestino = yDescripcion + f.descripcion;
  const yOrigen = yDestino + f.destino;
  const yPeso = yOrigen + f.origen;
  const yBulto = yPeso + f.peso;
  const xMedio = X0 + Math.round(ANCHO / 2);

  const zpl: string[] = ["^XA", "^CI28", `^PW${ANCHO_ETIQUETA}`, `^LL${LARGO_ETIQUETA}`, "^LH0,0"];

  // Recuadro y líneas: todo negro, sin rellenos.
  zpl.push(`^FO${X0},${Y0}^GB${ANCHO},${ALTO},4^FS`);
  for (const y of [yExportador, yImportador, yDescripcion, yDestino, yOrigen, yPeso, yBulto]) zpl.push(lineaHorizontal(y));
  zpl.push(`^FO${xMedio - 1},${yPeso}^GB3,${f.peso},3^FS`);

  // 0) Leyenda.
  zpl.push(campo("MERCADERÍA DE EXPORTACIÓN", { x: xT, y: yLeyenda, ancho: anchoT, alto: f.leyenda }, { lineas: 1, max: 46, min: ALTO_MINIMO }));

  // 1 y 2) Exportador (con CUIT) e importador (con su ID fiscal): nombre al medio, dato fiscal abajo.
  const parte = (yFila: number, altoFila: number, titulo: string, nombre: string, fiscal: string) => {
    const altoFiscal = 40;
    const yFiscal = yFila + altoFila - 10 - altoFiscal;
    const yNombre = yFila + 44;
    zpl.push(etiqueta(titulo, xT, yFila, anchoT));
    zpl.push(campo(nombre, { x: xT, y: yNombre, ancho: anchoT, alto: yFiscal - 4 - yNombre }, { lineas: 2, max: 56, min: ALTO_MINIMO }));
    zpl.push(campo(fiscal, { x: xT, y: yFiscal, ancho: anchoT, alto: altoFiscal }, { lineas: 1, max: altoFiscal, min: ALTO_MINIMO }));
  };
  parte(yExportador, f.exportador, "EXPORTADOR", r.exportador, `CUIT ${r.cuitExportador}`);
  parte(yImportador, f.importador, "IMPORTADOR", r.importador, `ID FISCAL ${r.idFiscalImportador}`);

  // 3, 4 y 5) Etiqueta chica + valor.
  const etiquetaYValor = (yFila: number, altoFila: number, titulo: string, valor: string, max: number) => {
    zpl.push(etiqueta(titulo, xT, yFila, anchoT));
    zpl.push(campo(valor, cajaValor(xT, yFila, anchoT, altoFila), { lineas: 2, max, min: ALTO_MINIMO }));
  };
  etiquetaYValor(yDescripcion, f.descripcion, "DESCRIPCIÓN DE LA MERCADERÍA", r.descripcion, 52);
  etiquetaYValor(yDestino, f.destino, "PAÍS DE DESTINO", r.destino, 56);
  etiquetaYValor(yOrigen, f.origen, "PAÍS DE ORIGEN", r.origen, 56);

  // 6a) Peso de este bulto: dos columnas.
  const anchoCol = Math.round(ANCHO / 2) - 2 * PAD; // 360
  const columnas: [number, string, string][] = [
    [X0 + PAD, "KG BRUTOS", r.kgBrutos],
    [xMedio + PAD, "KG NETOS", r.kgNetos],
  ];
  for (const [x, titulo, valor] of columnas) {
    zpl.push(etiqueta(titulo, x, yPeso, anchoCol));
    zpl.push(campo(valor, cajaValor(x, yPeso, anchoCol, f.peso), { lineas: 1, max: 70, min: ALTO_MINIMO }));
  }

  // 6b) Número de bulto, lo más grande de la etiqueta.
  zpl.push(etiqueta("BULTO", xT, yBulto, anchoT));
  const cajaBulto = cajaValor(xT, yBulto, anchoT, ALTO_BULTO);
  zpl.push(campo(`${r.numero}/${r.total}`, cajaBulto, { lineas: 1, max: cajaBulto.alto, min: ALTO_MINIMO }));

  zpl.push("^PQ1", "^XZ");
  return zpl.join("\n");
}

/** Una cadena ZPL por rótulo, en el mismo orden. */
export function zplDeRotulos(rotulos: readonly RotuloExportacion[]): string[] {
  return rotulos.map(zplDeRotulo);
}
