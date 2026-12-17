import {
  CAMPOS_CLIENTE,
  clienteCompleto,
  limpiarCampo,
  PAISES_EXPORTACION,
  type ClienteExportacion,
} from "@/schemas/exportaciones/exportaciones";

import type { ResultadoPl } from "./pl";

// Rótulos de bultos de exportación. UN SOLO formato para todos los países (el que el Panel
// Logístico usaba para Uruguay): exportador e importador con su ID fiscal, descripción genérica,
// destino, origen, N/T y los kg brutos y netos de cada bulto, que salen del mismo Excel del PL
// (una caja = un bulto). El importador, su ID fiscal y el destino salen de la ficha del cliente
// del país (Exportaciones → Clientes).

export const EXPORTADOR = "CHEEK SA";
export const CUIT_EXPORTADOR = "30-67729108-3";
export const DESCRIPCION_MERCADERIA = "PRENDAS DE VESTIR Y ACCESORIOS";
/** Tope de bultos por PDF: evita colgar el navegador con un Excel mal armado. */
export const MAX_BULTOS = 999;

export type OrigenMercaderia = "nacional" | "importado";
export const ORIGENES_MERCADERIA: Record<OrigenMercaderia, { etiqueta: string; texto: string }> = {
  nacional: { etiqueta: "Nacional", texto: "HECHO EN ARGENTINA" },
  importado: { etiqueta: "Importado", texto: "HECHO EN CHINA" },
};

export interface RotuloExportacion {
  exportador: string;
  cuitExportador: string;
  /** Razón social del cliente del país. */
  importador: string;
  /** ID fiscal del cliente del país (CUIT, NIF/CIF…), tal como se cargó. */
  idFiscalImportador: string;
  descripcion: string;
  /** País del cliente en mayúsculas ("ESPAÑA", "URUGUAY"). */
  destino: string;
  origen: string;
  /** Ya formateados con coma y 2 decimales ("18,40"). */
  kgBrutos: string;
  kgNetos: string;
  numero: number;
  total: number;
}

export type ResultadoRotulos = { ok: true; rotulos: RotuloExportacion[] } | { ok: false; errores: string[] };

/** kg con coma decimal y 2 decimales ("18,40"), redondeando al decagramo. */
export function formatoKg2(gramos: number): string {
  const signo = gramos < 0 ? "-" : "";
  const dag = Math.round(Math.abs(gramos) / 10);
  return `${signo}${Math.floor(dag / 100)},${String(dag % 100).padStart(2, "0")}`;
}

export interface DatosRotulos {
  /** El PL ya leído con procesarExcelPl, o null si todavía no se subió. */
  pl: ResultadoPl | null | undefined;
  /** Cliente del país elegido (de GET /api/exportaciones/clientes). */
  cliente: ClienteExportacion | null | undefined;
  origen: OrigenMercaderia | null | undefined;
}

/** Mensaje claro de qué le falta al cliente (o null si está completo). */
function errorCliente(cliente: ClienteExportacion | null | undefined): string | null {
  if (!cliente) return "Elegí el país de destino: de su cliente salen el importador, el ID fiscal y el destino.";
  // Copia sin estrechar: clienteCompleto es un type guard y en la rama "incompleto" dejaría `cliente` como never.
  const c: ClienteExportacion = cliente;
  if (clienteCompleto(c)) return null;
  const pais = PAISES_EXPORTACION.find((p) => p.pais === cliente.pais)?.nombre ?? cliente.pais;
  const faltan = CAMPOS_CLIENTE.filter(({ campo }) => limpiarCampo(cliente[campo]) === "").map((x) => x.nombre);
  const lista = faltan.length > 1 ? `${faltan.slice(0, -1).join(", ")} y ${faltan[faltan.length - 1]}` : (faltan[0] ?? "");
  return `Completá los datos del cliente de ${pais} en Exportaciones → Clientes (falta ${lista}).`;
}

/**
 * Un rótulo por caja del PL, en el orden de su número de caja. La numeración es la posición
 * (1/N … N/N) y no el número de caja del Excel: si el Excel salta un número, el rótulo igual
 * tiene que decir cuántos bultos viajan en total. El neto es el mismo del PL (bruto − tara).
 */
export function armarRotulos({ pl, cliente, origen }: DatosRotulos): ResultadoRotulos {
  const errores: string[] = [];
  if (!pl) errores.push("Subí el Excel del PL: de ahí salen los bultos y sus kilos.");
  else {
    const fallas = pl.alertas.filter((a) => a.nivel === "error");
    if (fallas.length) for (const a of fallas) errores.push(a.detalle ? `${a.mensaje} ${a.detalle}` : a.mensaje);
    else if (!pl.cajas.length) errores.push("El Excel del PL no tiene cajas.");
    else if (pl.cajas.length > MAX_BULTOS) errores.push(`El PL tiene ${pl.cajas.length} cajas: el máximo es ${MAX_BULTOS} por PDF.`);
    else if (pl.cajas.some((c) => !Number.isFinite(c.pesoBrutoG) || c.pesoNetoG <= 0)) errores.push("Hay cajas sin peso bruto válido en el Excel del PL.");
  }
  const falla = errorCliente(cliente);
  if (falla) errores.push(falla);
  if (!origen || !(origen in ORIGENES_MERCADERIA)) errores.push("Elegí si la mercadería es Nacional o Importada.");
  if (errores.length || !pl || !origen || !clienteCompleto(cliente)) return { ok: false, errores };

  const importador = limpiarCampo(cliente.razonSocial);
  const idFiscalImportador = limpiarCampo(cliente.idFiscal);
  const destino = limpiarCampo(cliente.paisNombre).toUpperCase();
  const total = pl.cajas.length;
  const rotulos = [...pl.cajas]
    .sort((a, b) => a.numero - b.numero)
    .map((c, i) => ({
      exportador: EXPORTADOR,
      cuitExportador: CUIT_EXPORTADOR,
      importador,
      idFiscalImportador,
      descripcion: DESCRIPCION_MERCADERIA,
      destino,
      origen: ORIGENES_MERCADERIA[origen].texto,
      kgBrutos: formatoKg2(c.pesoBrutoG),
      kgNetos: formatoKg2(c.pesoNetoG),
      numero: i + 1,
      total,
    }));
  return { ok: true, rotulos };
}

/** Rotulos_<País>_<Excel sin extensión>.pdf, sin tildes ni caracteres que Windows no acepta. */
export function nombreArchivoRotulos(paisNombre: string, nombreExcel: string): string {
  const limpio = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "_")
      .trim();
  const base = nombreExcel.trim().replace(/\.[^.]+$/, "") || "PL";
  return `Rotulos_${limpio(paisNombre.trim()) || "Exportacion"}_${limpio(base)}.pdf`;
}
