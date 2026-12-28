import { degrees, PDFDocument } from "pdf-lib";
import { z } from "zod";

import { TIPO_EXCLUIDO } from "@/schemas/expedicion/guias";

/** Expedición › Guías: reglas puras (sin red ni base). */

/* ---------------- Crudo de despacho/find_by_cab ---------------- */

const texto = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? null : String(v).trim() || null));
/** Cantidades: null del WMS = 0. */
const cantidad = z.coerce
  .number()
  .nullish()
  .transform((v) => Math.max(0, Math.round(v ?? 0)));

export const GuiasCabWmsSchema = z.array(
  z.object({
    despacho_cab_id: z.number().int().positive(),
    guia: z.number().int().positive(),
    tipo: texto,
    cliente_nombre: texto,
    transporte_nombre: texto,
    estado_nombre: texto,
    cajas: cantidad,
    unidades: cantidad,
    fecha_creacion: z.iso.datetime({ offset: true }),
  }),
);
export type GuiasCabWms = z.infer<typeof GuiasCabWmsSchema>;

/* ---------------- Mapeo a la RPC expedicion_guias_guardar ---------------- */

export type FilaGuia = {
  cab_id: number;
  numero: number;
  tipo: string;
  cliente: string;
  cliente_codigo: string | null;
  transporte: string | null;
  estado: string;
  cajas: number;
  unidades: number;
  creada_en: string;
};

/** "1497 DISTRITO ARCOS" → "1497"; sin número inicial → null. */
export const codigoDeCliente = (nombre: string): string | null => /^(\d+)(\s|$)/.exec(nombre.trim())?.[1] ?? null;

/** Guías del WMS → filas de la RPC, sin ECOM. El tipo va en mayúsculas: es la clave de las copias. */
export function filasDeGuias(crudas: GuiasCabWms): FilaGuia[] {
  return crudas.flatMap((g) => {
    const tipo = (g.tipo ?? "SIN TIPO").toUpperCase();
    if (tipo === TIPO_EXCLUIDO) return [];
    const cliente = g.cliente_nombre ?? "SIN CLIENTE";
    return [
      {
        cab_id: g.despacho_cab_id,
        numero: g.guia,
        tipo,
        cliente,
        cliente_codigo: codigoDeCliente(cliente),
        transporte: g.transporte_nombre,
        estado: g.estado_nombre ?? "SIN ESTADO",
        cajas: g.cajas,
        unidades: g.unidades,
        creada_en: g.fecha_creacion,
      },
    ];
  });
}

/* ---------------- Packing list ---------------- */

export type CajaSku = { caja: string; sku: string };

const COL_CAJA = 2;
const COL_SKU = 4;

/** CSV "Guia; Cliente cc; Caja; Remito; Sku; Descripcion; Cant; SkuCant" → pares caja × SKU sin repetir. */
export function parsearPacking(csv: string): CajaSku[] {
  const pares = new Map<string, CajaSku>();
  for (const linea of csv.split(/\r?\n/)) {
    const columnas = linea.split(";");
    const caja = columnas[COL_CAJA]?.trim() ?? "";
    const sku = columnas[COL_SKU]?.trim() ?? "";
    if (!caja || !sku) continue;
    if (caja.toLowerCase() === "caja" && sku.toLowerCase() === "sku") continue;
    pares.set(JSON.stringify([caja, sku]), { caja, sku });
  }
  return [...pares.values()];
}

/** ¿Hay que leer el packing list? Solo PROPIO con cajas, si nunca se leyó o cambió la cantidad de cajas. */
export const faltaPacking = (g: { tipo: string; cajas: number; packing_cajas: number | null }): boolean =>
  g.tipo.toUpperCase() === "PROPIO" && g.cajas > 0 && g.packing_cajas !== g.cajas;

/* ---------------- PDF ---------------- */

/** Formulario de imprimir_guia_pdf / imprimir_remito_pdf (sin impresora: devuelve el PDF). */
export const formPdf = (cabId: number, copias: number): URLSearchParams =>
  new URLSearchParams({ cantidad: String(copias), despachos: String(cabId), impresora_id: "" });

/** Un solo PDF con todas las páginas, en el orden recibido y con su rotación. */
export async function unirPdfs(partes: readonly Uint8Array[]): Promise<Uint8Array> {
  const salida = await PDFDocument.create();
  for (const parte of partes) {
    const origen = await PDFDocument.load(parte, { updateMetadata: false });
    const rotaciones = origen.getPages().map((p) => p.getRotation().angle);
    const paginas = await salida.copyPages(origen, origen.getPageIndices());
    paginas.forEach((pagina, i) => {
      pagina.setRotation(degrees(rotaciones[i] ?? 0));
      salida.addPage(pagina);
    });
  }
  return salida.save();
}
