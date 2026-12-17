import { leerLibroXlsx } from "@/lib/maestros/leerXlsx";
import { escribirXlsx } from "@/lib/productividad/escribirXlsx";

import {
  HOJA_DETALLE,
  HOJA_RESUMEN,
  PLANTILLA_DETALLE,
  PLANTILLA_RESUMEN,
  procesarHojasPl,
  totalesVacios,
  type HojaCruda,
  type ResultadoPl,
} from "./pl";

// Lectura y escritura del Excel del PL con los helpers propios del proyecto (sin la librería
// `xlsx` de npm). Va aparte de pl.ts para que la lógica pura no arrastre el lector/escritor.

const EXCEL_INVALIDO: ResultadoPl = {
  cajas: [],
  alertas: [
    {
      nivel: "error",
      mensaje: "No se pudo leer el archivo: no es un Excel válido o está dañado.",
      detalle: "Guardalo como .xlsx y volvé a subirlo.",
    },
  ],
  totales: totalesVacios,
  renglonesDetalle: 0,
};

/**
 * Lee el archivo subido (.xlsx) y lo procesa. Un archivo que no es Excel sale como error, no
 * como excepción. Las celdas llegan como texto ("9.85" para un número de Excel, "9,85" si se
 * tipeó como texto): procesarHojasPl acepta los dos.
 */
export async function procesarExcelPl(buffer: ArrayBuffer): Promise<ResultadoPl> {
  let hojas: HojaCruda[];
  try {
    hojas = await leerLibroXlsx(buffer);
  } catch {
    return { ...EXCEL_INVALIDO, alertas: EXCEL_INVALIDO.alertas.map((a) => ({ ...a })) };
  }
  if (!hojas.length) return { ...EXCEL_INVALIDO, alertas: EXCEL_INVALIDO.alertas.map((a) => ({ ...a })) };
  return procesarHojasPl(hojas);
}

/** Plantilla de ejemplo (.xlsx en bytes) con los encabezados exactos que espera el importador y filas de muestra. */
export function armarPlantillaPl(): Promise<Uint8Array> {
  return escribirXlsx([
    { nombre: HOJA_RESUMEN, filas: PLANTILLA_RESUMEN, anchos: [13, 14, 10, 11] },
    { nombre: HOJA_DETALLE, filas: PLANTILLA_DETALLE, anchos: [14, 11, 30, 10, 7, 10, 14] },
  ]);
}
