import { modulosCode128 } from "@/lib/expedicion/hojaPdf";
import { MAX_CARACTERES_QR, matrizQr } from "@/lib/expedicion/qr";
import { cmADots, DPI_ETIQUETAS } from "@/lib/expedicion/zplEtiquetas";
import { escaparZpl } from "@/lib/exportaciones/zplRotulos";
import {
  MAX_CARACTERES_LISTA,
  MAX_CELDA,
  MAX_COLUMNAS,
  MAX_COPIAS,
  MAX_FILAS,
  MAX_FISICAS_POR_TANDA,
  TAMANOS_ETIQUETA,
  type Alineacion,
  type DatosModelo,
  type DisenoEtiqueta,
  type TamanoEtiqueta,
  type TamanoTexto,
} from "@/schemas/expedicion/generador";

/**
 * Motor del generador de etiquetas. `componerEtiqueta` ubica todo en dots de la Zebra (203 dpi) y de ahí salen la vista
 * previa y el ZPL, así lo que se ve es lo que se imprime. Puro: sin DOM ni red.
 */

/* ---------------- Datos → renglones ---------------- */

export interface RenglonEtiqueta {
  codigo: string;
  /** Segunda línea; "" si no hay. */
  segunda: string;
}

/** Qué se imprime de una lista. No se guarda en el modelo. */
export interface FiltroLista {
  /** Valor de la columna de filtro; null = todos. */
  valor: string | null;
  /** Texto contenido en el código; "" = todos. */
  buscar: string;
}

/** Solo texto, sin números: una única etiqueta que se repite con las copias. */
export const esTextoFijo = (datos: DatosModelo): boolean => datos.origen === "serie" && datos.desde === "";

/** Renglones a imprimir y cuántas filas elegidas se saltean por no tener código. */
export function renglonesDe(datos: DatosModelo, filtro: FiltroLista): { renglones: RenglonEtiqueta[]; sinCodigo: number } {
  if (datos.origen === "serie") {
    if (esTextoFijo(datos)) return { renglones: [{ codigo: datos.prefijo.trim(), segunda: "" }], sinCodigo: 0 };
    const desde = Number(datos.desde);
    const renglones = Array.from({ length: Number(datos.hasta) - desde + 1 }, (_, i) => ({
      codigo: datos.prefijo + String(desde + i).padStart(datos.desde.length, "0"),
      segunda: "",
    }));
    return { renglones, sinCodigo: 0 };
  }
  const { columnaCodigo, columnaSegunda, columnaFiltro } = datos;
  const buscar = filtro.buscar.trim().toLowerCase();
  const elegidas = datos.filas.filter(
    (f) =>
      (columnaFiltro === null || filtro.valor === null || (f[columnaFiltro] ?? "") === filtro.valor) &&
      (f[columnaCodigo] ?? "").toLowerCase().includes(buscar),
  );
  const renglones = elegidas
    .filter((f) => f[columnaCodigo])
    .map((f) => ({ codigo: f[columnaCodigo], segunda: columnaSegunda === null ? "" : (f[columnaSegunda] ?? "") }));
  return { renglones, sinCodigo: elegidas.length - renglones.length };
}

/** Valores distintos de una columna, en orden natural (Pasillo 2 antes que Pasillo 10). */
export const valoresDeColumna = (filas: readonly string[][], columna: number): string[] =>
  [...new Set(filas.map((f) => f[columna] ?? ""))].filter(Boolean).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

/** Tabla cruda de Excel → columnas y filas del modelo. La primera fila con datos es el encabezado. Lanza Error con el motivo. */
export function listaDeTabla(tabla: readonly (readonly string[])[]): { columnas: string[]; filas: string[][] } {
  const limpia = tabla.map((f) => f.map((c) => c.replace(/\s+/g, " ").trim())).filter((f) => f.some(Boolean));
  if (limpia.length < 2) throw new Error("El Excel tiene que tener una fila de títulos y al menos una de datos.");
  const ancho = Math.max(...limpia.map((f) => f.length));
  const usadas = Array.from({ length: ancho }, (_, c) => c).filter((c) => limpia.some((f) => f[c]));
  const [titulos, ...filas] = limpia.map((f) => usadas.map((c) => f[c] ?? ""));
  if (usadas.length > MAX_COLUMNAS) throw new Error(`La lista admite hasta ${MAX_COLUMNAS} columnas y tiene ${usadas.length}.`);
  if (filas.length > MAX_FILAS) throw new Error("La lista admite hasta 10.000 filas.");
  const larga = [titulos, ...filas].findIndex((f) => f.some((c) => c.length > MAX_CELDA));
  if (larga >= 0) throw new Error(`Hay una celda con más de ${MAX_CELDA} caracteres en la fila ${larga + 1}.`);
  if (JSON.stringify(filas).length > MAX_CARACTERES_LISTA) {
    throw new Error("La lista es muy pesada. Dejá en el Excel solo las columnas que van en la etiqueta.");
  }
  return { columnas: titulos.map((t, i) => t || `Columna ${i + 1}`), filas };
}

/* ---------------- Hojas y partes ---------------- */

export const porHoja = (d: DisenoEtiqueta): 1 | 2 => (d.tamano === "10x15" && d.dosPorEtiqueta ? 2 : 1);

/** Agrupa los renglones por etiqueta física. */
export function hojasDe(d: DisenoEtiqueta, renglones: readonly RenglonEtiqueta[]): RenglonEtiqueta[][] {
  const n = porHoja(d);
  return Array.from({ length: Math.ceil(renglones.length / n) }, (_, i) => renglones.slice(i * n, (i + 1) * n));
}

/** Una etiqueta única se puede repetir hasta completar la tanda. */
export const maximoDeCopias = (hojas: number): number => (hojas === 1 ? MAX_FISICAS_POR_TANDA : MAX_COPIAS);

/** Partes de hasta 500 etiquetas físicas (con copias): índices [desde, hasta) de hojas. */
export function partesDe(hojas: number, copias: number): { desde: number; hasta: number }[] {
  const porParte = Math.max(1, Math.floor(MAX_FISICAS_POR_TANDA / copias));
  return Array.from({ length: Math.ceil(hojas / porParte) }, (_, i) => ({
    desde: i * porParte,
    hasta: Math.min(hojas, (i + 1) * porParte),
  }));
}

/* ---------------- Composición en dots ---------------- */

export type ElementoEtiqueta =
  | { tipo: "barras"; x: number; y: number; alto: number; modulo: number; texto: string }
  | { tipo: "qr"; x: number; y: number; modulo: number; texto: string }
  /** Una línea alineada en la caja de `ancho` a partir de x; `alto` es el de la letra. */
  | { tipo: "texto"; x: number; y: number; ancho: number; alto: number; alineacion: Alineacion; texto: string }
  /** Línea de corte: solo guía en la vista previa, no se imprime. */
  | { tipo: "corte"; y: number };

export const medidasDots = (t: TamanoEtiqueta) => ({
  ancho: cmADots(TAMANOS_ETIQUETA[t].anchoCm, DPI_ETIQUETAS),
  alto: cmADots(TAMANOS_ETIQUETA[t].altoCm, DPI_ETIQUETAS),
});

/** Margen de 4 mm: también es zona muda de los códigos junto con ZONA_MUDA. */
const MARGEN = 32;
const SEPARACION = 16;
const ALTO_TITULO = 44;
const ALTO_TEXTO: Record<TamanoTexto, number> = { chico: 44, mediano: 76, grande: 120 };
/** Una 10 × 15 entera se lee de más lejos: los textos crecen. */
const ALTO_ZONA_GRANDE = 800;
const AUMENTO_TEXTO = 1.7;
/** Ancho de letra respecto del alto. Holgado: si una línea no entra, la Zebra la encima. */
const ANCHO_LETRA = 0.62;
/** La Zebra dibuja mayúsculas y números desde arriba de la letra y deja libre el resto (medido en una impresión real). */
export const ALTO_TINTA = 0.78;
const ZONA_MUDA_BARRAS = 10;
const ZONA_MUDA_QR = 4;
const MODULO_MAXIMO_BARRAS = 5;
/** Con menos de 2 dots por módulo (0,25 mm) los lectores fallan. */
const MODULO_MINIMO_BARRAS = 2;

const modulosDeBarras = (largo: number) => 11 * (largo + 2) + 13;
const ANCHO_UTIL = cmADots(10, DPI_ETIQUETAS) - 2 * MARGEN;

/** Caracteres que entran en barras con el módulo mínimo. */
export const MAX_CARACTERES_BARRAS = Math.floor((ANCHO_UTIL / MODULO_MINIMO_BARRAS - 2 * ZONA_MUDA_BARRAS - 13) / 11) - 2;

/** Motivo por el que un código no se puede imprimir así, o null. */
export function problemaDeCodigo(d: DisenoEtiqueta, codigo: string): string | null {
  if (d.codigo === "ninguno") return null;
  if (!/^[\x20-\x7e]+$/.test(codigo)) return `"${codigo}" tiene acentos, ñ o símbolos que no van en un código. Usá Solo texto.`;
  if (d.codigo === "barras" && codigo.length > MAX_CARACTERES_BARRAS) {
    return `"${codigo}" es muy largo para barras (hasta ${MAX_CARACTERES_BARRAS} caracteres). Usá QR.`;
  }
  if (d.codigo === "qr" && codigo.length > MAX_CARACTERES_QR) {
    return `"${codigo}" es muy largo para QR (hasta ${MAX_CARACTERES_QR} caracteres).`;
  }
  return null;
}

/** Primer problema entre los renglones, o null. */
export function problemaDeRenglones(d: DisenoEtiqueta, renglones: readonly RenglonEtiqueta[]): string | null {
  for (const r of renglones) {
    const p = problemaDeCodigo(d, r.codigo);
    if (p) return p;
  }
  return null;
}

const altoParaAncho = (texto: string, deseado: number) =>
  Math.max(12, Math.min(deseado, Math.floor(ANCHO_UTIL / (ANCHO_LETRA * Math.max(1, texto.length)))));

/** Dónde empieza un código de `ancho` dots, con lugar para su zona muda contra el borde. */
function xDeCodigo(alineacion: Alineacion, anchoEtiqueta: number, ancho: number, zonaMuda: number): number {
  const borde = Math.max(MARGEN, zonaMuda);
  if (alineacion === "izquierda") return borde;
  if (alineacion === "derecha") return anchoEtiqueta - borde - ancho;
  return Math.round((anchoEtiqueta - ancho) / 2);
}

function componerZona(d: DisenoEtiqueta, r: RenglonEtiqueta, y0: number, alto: number): ElementoEtiqueta[] {
  const { ancho } = medidasDots(d.tamano);
  const aumento = alto > ALTO_ZONA_GRANDE ? AUMENTO_TEXTO : 1;
  const linea = (texto: string, deseado: number) => ({ texto, alto: altoParaAncho(texto, Math.round(deseado * aumento)) });
  const arriba = d.titulo ? [linea(d.titulo, ALTO_TITULO)] : [];
  const abajo = [
    linea(r.codigo, ALTO_TEXTO[d.texto] * (d.codigo === "ninguno" ? 2 : 1)),
    ...(r.segunda ? [linea(r.segunda, ALTO_TITULO)] : []),
  ];
  const deTextos = [...arriba, ...abajo].reduce((s, l) => s + l.alto + SEPARACION, 0) - SEPARACION;

  // El código ocupa lo que dejan los textos.
  const libre = alto - 2 * MARGEN - deTextos - SEPARACION;
  let codigo: { alto: number; en: (y: number) => ElementoEtiqueta } | null = null;
  if (d.codigo === "barras") {
    const modulos = modulosDeBarras(r.codigo.length);
    const modulo = Math.min(MODULO_MAXIMO_BARRAS, Math.floor(ANCHO_UTIL / (modulos + 2 * ZONA_MUDA_BARRAS)));
    const altoBarras = Math.min(libre, Math.round(alto * 0.5));
    const x = xDeCodigo(d.alineacion, ancho, modulos * modulo, ZONA_MUDA_BARRAS * modulo);
    codigo = { alto: altoBarras, en: (y) => ({ tipo: "barras", x, y, alto: altoBarras, modulo, texto: r.codigo }) };
  } else if (d.codigo === "qr") {
    const n = matrizQr(r.codigo).length;
    const modulo = Math.floor(Math.min(libre / n, ANCHO_UTIL / (n + 2 * ZONA_MUDA_QR)));
    const x = xDeCodigo(d.alineacion, ancho, n * modulo, ZONA_MUDA_QR * modulo);
    codigo = { alto: n * modulo, en: (y) => ({ tipo: "qr", x, y, modulo, texto: r.codigo }) };
  }

  const total = deTextos + (codigo ? codigo.alto + SEPARACION : 0);
  // Se centra lo que se ve: el blanco de abajo de la última línea no cuenta.
  const blanco = abajo[abajo.length - 1].alto * (1 - ALTO_TINTA);
  let y = y0 + Math.round((alto - total + blanco) / 2);
  const elementos: ElementoEtiqueta[] = [];
  const ponerTexto = (l: { texto: string; alto: number }) => {
    elementos.push({ tipo: "texto", x: MARGEN, y, ancho: ANCHO_UTIL, alto: l.alto, alineacion: d.alineacion, texto: l.texto });
    y += l.alto + SEPARACION;
  };
  arriba.forEach(ponerTexto);
  if (codigo) {
    elementos.push(codigo.en(y));
    y += codigo.alto + SEPARACION;
  }
  abajo.forEach(ponerTexto);
  return elementos;
}

/** Una etiqueta física con sus 1 o 2 renglones. Los códigos tienen que haber pasado `problemaDeCodigo`. */
export function componerEtiqueta(d: DisenoEtiqueta, hoja: readonly RenglonEtiqueta[]): ElementoEtiqueta[] {
  const { alto } = medidasDots(d.tamano);
  const n = porHoja(d);
  const zona = Math.floor(alto / n);
  const elementos = hoja.slice(0, n).flatMap((r, i) => componerZona(d, r, i * zona, zona));
  return n === 2 ? [...elementos, { tipo: "corte", y: zona }] : elementos;
}

/* ---------------- Rectángulos de los códigos (los usa también la vista previa) ---------------- */

export interface Rectangulo {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export function rectangulosDeBarras(e: Extract<ElementoEtiqueta, { tipo: "barras" }>): Rectangulo[] {
  let x = e.x;
  return modulosCode128(e.texto).flatMap((m, i) => {
    const r = { x, y: e.y, ancho: m * e.modulo, alto: e.alto };
    x += r.ancho;
    return i % 2 === 0 ? [r] : [];
  });
}

/** Un rectángulo por tramo negro de cada fila. */
export function rectangulosDeQr(e: Extract<ElementoEtiqueta, { tipo: "qr" }>): Rectangulo[] {
  return matrizQr(e.texto).flatMap((fila, f) => {
    const tramos: Rectangulo[] = [];
    for (let c = 0; c < fila.length; c++) {
      if (!fila[c]) continue;
      const inicio = c;
      while (fila[c + 1]) c++;
      tramos.push({ x: e.x + inicio * e.modulo, y: e.y + f * e.modulo, ancho: (c - inicio + 1) * e.modulo, alto: e.modulo });
    }
    return tramos;
  });
}

/* ---------------- ZPL ---------------- */

const JUSTIFICADO: Record<Alineacion, string> = { izquierda: "L", centro: "C", derecha: "R" };

function zplDeElemento(e: ElementoEtiqueta): string[] {
  switch (e.tipo) {
    case "barras":
      // En ^BC el ">" abre un comando: ">0" es el carácter ">".
      return [`^FO${e.x},${e.y}^BY${e.modulo},3,${e.alto}^BCN,${e.alto},N,N,N^FH\\^FD${escaparZpl(e.texto).replace(/>/g, ">0")}^FS`];
    case "qr":
      // Dibujado: el tamaño y la posición salen iguales a la vista previa.
      return rectangulosDeQr(e).map((r) => `^FO${r.x},${r.y}^GB${r.ancho},${r.alto},${Math.min(r.ancho, r.alto)}^FS`);
    case "texto":
      return [`^FO${e.x},${e.y}^A0N,${e.alto}^FB${e.ancho},1,0,${JUSTIFICADO[e.alineacion]}^FH\\^FD${escaparZpl(e.texto)}^FS`];
    case "corte":
      return [];
  }
}

/** Una cadena ZPL por etiqueta física; las copias van en ^PQ. */
export function zplDeModelo(d: DisenoEtiqueta, hojas: readonly (readonly RenglonEtiqueta[])[], copias: number): string[] {
  const { ancho, alto } = medidasDots(d.tamano);
  return hojas.map((hoja) =>
    ["^XA", "^CI28", `^PW${ancho}`, `^LL${alto}`, ...componerEtiqueta(d, hoja).flatMap(zplDeElemento), `^PQ${copias}`, "^XZ"].join("\n"),
  );
}
