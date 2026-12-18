import { ETIQUETAS_POR_HOJA } from "@/schemas/expedicion/etiquetas";

/**
 * ZPL de las etiquetas interlocal (Expedición › Etiquetas). Port EXACTO de `construirZplParDeEtiquetas` /
 * `construirZplLote` del Panel (wms-reportes/imprimir-etiquetas.js) con su config por defecto:
 * 203 dpi, 10 cm de ancho (^PW) y 15 cm de largo (^LL) en la ZD421.
 *
 * Cada etiqueta física lleva DOS códigos (uno por mitad de 7,5 cm): Code128 sin línea de interpretación
 * (`^BCN,,N,N,N`, módulo 3) + el texto legible aparte con `^A0N,90,75`. Puro: sin DOM ni red.
 *
 * A diferencia del Panel (que manda todo el lote junto por TCP), `zplDeEtiquetas` devuelve UNA cadena por
 * etiqueta física para mandarlas en lotes con `imprimirRotulos` (src/lib/exportaciones/zebra.ts).
 */

export const DPI_ETIQUETAS = 203;
export const ANCHO_CM_ETIQUETAS = 10;
export const LARGO_CM_ETIQUETAS = 15;

/** Ancho máximo del cabezal de la ZD421 (4 pulgadas) a 203 dpi. */
const ANCHO_MAXIMO_DOTS_203DPI = 832;

/** Centímetros → dots según el DPI (igual que el Panel). */
export function cmADots(cm: number, dpi: number): number {
  return Math.round((cm / 2.54) * dpi);
}

const ANCHO_DOTS = cmADots(ANCHO_CM_ETIQUETAS, DPI_ETIQUETAS); // 799
const LARGO_DOTS = cmADots(LARGO_CM_ETIQUETAS, DPI_ETIQUETAS); // 1199
if (ANCHO_DOTS > ANCHO_MAXIMO_DOTS_203DPI) {
  // Imposible con las constantes de arriba; se deja como guarda por si alguien las cambia.
  throw new Error(`El ancho (${ANCHO_DOTS} dots) supera el máximo del cabezal de la ZD421 (${ANCHO_MAXIMO_DOTS_203DPI} dots).`);
}

/**
 * ZPL de UNA etiqueta física con uno o dos códigos (el segundo, si viene, va en la mitad de abajo).
 * Mismo texto y orden de comandos que el Panel, unidos con "\n".
 */
export function zplHojaEtiquetas([texto1, texto2]: readonly [string, string?]): string {
  const anchoDots = ANCHO_DOTS;
  const largoDots = LARGO_DOTS;

  const margenX = Math.round(anchoDots * 0.1);
  const altoBarra = Math.round(anchoDots * 0.35);
  const zonaAlto = Math.round(largoDots / 2);
  const separacionTexto = Math.round(zonaAlto * 0.06);
  const margenVertical = Math.round((zonaAlto - altoBarra - separacionTexto - 90) / 2);

  const campos: string[] = [];
  [texto1, texto2].forEach((texto, i) => {
    if (!texto) return;
    const offsetY = i * zonaAlto;
    const barraY = offsetY + margenVertical;
    const textoY = barraY + altoBarra + separacionTexto;
    campos.push(
      `^FO${margenX},${barraY}`,
      `^BY3,3,${altoBarra}`,
      "^BCN,,N,N,N",
      `^FD${texto}^FS`,
      `^FO${margenX},${textoY}`,
      "^A0N,90,75",
      `^FD${texto}^FS`,
    );
  });

  return ["^XA", `^PW${anchoDots}`, `^LL${largoDots}`, ...campos, "^XZ"].join("\n");
}

/**
 * Agrupa los textos de a 2 y devuelve una cadena ZPL por etiqueta física (ceil(n/2) cadenas).
 * `zplDeEtiquetas(t).join("\n")` es idéntico a `construirZplLote(t)` del Panel.
 */
export function zplDeEtiquetas(textos: readonly string[]): string[] {
  const hojas: string[] = [];
  for (let i = 0; i < textos.length; i += ETIQUETAS_POR_HOJA) {
    const t1 = textos[i];
    if (t1 === undefined) continue;
    hojas.push(zplHojaEtiquetas([t1, textos[i + 1]]));
  }
  return hojas;
}
