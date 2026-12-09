/**
 * CSV para Excel (es-AR), puro: BOM UTF-8, separador `;`, fin de línea CRLF,
 * decimales con coma y celdas de texto con fórmulas neutralizadas.
 * Compartido por las exportaciones de No Ecom y Ecom.
 */

export const BOM = "﻿";
export const SEPARADOR = ";";
export const FIN_LINEA = "\r\n";

/** Celda de texto: neutraliza fórmulas (=, +, -, @, tab, CR) y pone comillas si hace falta. */
export function celdaTexto(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Decimal con coma y `decimales` fijos (formato es-AR para Excel). */
export function celdaDecimal(n: number, decimales: number): string {
  return n.toFixed(decimales).replace(".", ",");
}

/**
 * Arma el CSV completo: encabezado (escapado como texto) + filas ya formateadas
 * (cada celda debe venir escapada con `celdaTexto`/`celdaDecimal`/`String`).
 */
export function armarCsv(
  encabezado: readonly string[],
  filas: readonly (readonly string[])[],
): string {
  const lineas: string[] = [encabezado.map(celdaTexto).join(SEPARADOR)];
  for (const f of filas) lineas.push(f.join(SEPARADOR));
  return BOM + lineas.join(FIN_LINEA) + FIN_LINEA;
}
