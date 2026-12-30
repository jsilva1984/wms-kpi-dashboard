import { z } from "zod";

import { diasHabilesEntre } from "@/lib/avance/calcular";
import { filasDeGuias, type GuiasCabWms } from "@/lib/expedicion/guias";
import { sumarDias } from "@/lib/produccion/calcular";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { ESTADO_GUIA, normalizarCodigo, TIPO_GUIA } from "@/schemas/pack-hold/packHold";

/** Pack and Hold: reglas puras (sin red ni base). Fechas "YYYY-MM-DD" de Argentina. */

/* ---------------- Ventana de lectura ---------------- */

export const DIAS_VENTANA = 60;
export const DIAS_VENTANA_MAX = 365;
const DIAS_TRAMO = 30;

export type Tramo = { desde: string; hasta: string };

/** Primer día a leer: hoy-60 o la creación de la pendiente más vieja, sin pasar de 365 días. */
export function inicioVentana(hoy: string, pendienteMasVieja: string | null): string {
  const normal = sumarDias(hoy, -DIAS_VENTANA);
  if (pendienteMasVieja === null) return normal;
  const tope = sumarDias(hoy, -DIAS_VENTANA_MAX);
  const creada = hoyArgentina(new Date(pendienteMasVieja));
  if (creada >= normal) return normal;
  return creada > tope ? creada : tope;
}

/** Tramos de 30 días de `desde` a `hasta` (inclusive); cada uno repite el último día del anterior. */
export function armarTramos(desde: string, hasta: string): Tramo[] {
  const tramos: Tramo[] = [];
  for (let inicio = desde; ; ) {
    const fin = sumarDias(inicio, DIAS_TRAMO - 1);
    if (fin >= hasta) return [...tramos, { desde: inicio, hasta }];
    tramos.push({ desde: inicio, hasta: fin });
    inicio = fin;
  }
}

/* ---------------- Guías ---------------- */

/** Fila de `p_guias` de pack_hold_guardar. */
export type FilaGuiaPackHold = {
  cab_id: number;
  numero: number;
  cliente: string;
  cliente_codigo: string | null;
  creada_en: string;
  cajas: number;
  unidades: number;
};

/** Franquicias en DP_INICIADO, sin repetir (los tramos se solapan un día). */
export function filasPackHold(crudas: GuiasCabWms): FilaGuiaPackHold[] {
  const unicas = [...new Map(crudas.map((g) => [g.despacho_cab_id, g])).values()];
  return filasDeGuias(unicas)
    .filter((f) => normalizarCodigo(f.tipo) === TIPO_GUIA && normalizarCodigo(f.estado) === ESTADO_GUIA)
    .map(({ cab_id, numero, cliente, cliente_codigo, creada_en, cajas, unidades }) => ({
      cab_id,
      numero,
      cliente,
      cliente_codigo,
      creada_en,
      cajas,
      unidades,
    }));
}

/** Días hábiles desde el día siguiente a la creación hasta hoy; creada hoy = 0. */
export const diasHabiles = (creadaEn: string, hoy: string, feriados: ReadonlySet<string>): number =>
  diasHabilesEntre(sumarDias(hoyArgentina(new Date(creadaEn)), 1), hoy, feriados);

/* ---------------- Contenedores: despacho/{cabId}/find_by_det ---------------- */

const texto = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? null : String(v).trim() || null));

export const DetalleGuiaWmsSchema = z.array(
  z.object({
    caja: texto,
    // null = 0; si el campo no viene, la respuesta está fuera de formato.
    cantidad: z.coerce
      .number()
      .nullable()
      .transform((v) => Math.max(0, Math.round(v ?? 0))),
    remito: texto,
  }),
);
export type DetalleGuiaWms = z.infer<typeof DetalleGuiaWmsSchema>;

export type ContenedorGuia = { contenedor: string; unidades: number; remito: string | null };

/** Un renglón por contenedor, con sus unidades sumadas. Los renglones sin caja se saltean. */
export function contenedoresDe(detalle: DetalleGuiaWms): ContenedorGuia[] {
  const porCodigo = new Map<string, ContenedorGuia>();
  for (const { caja, cantidad, remito } of detalle) {
    const contenedor = normalizarCodigo(caja ?? "");
    if (!contenedor) continue;
    const previo = porCodigo.get(contenedor);
    if (previo) {
      previo.unidades += cantidad;
      previo.remito ??= remito;
    } else {
      porCodigo.set(contenedor, { contenedor, unidades: cantidad, remito });
    }
  }
  return [...porCodigo.values()];
}

/* ---------------- Packing list ---------------- */

export type SkuCantidad = { sku: string; cantidad: number };

const COL_CAJA = 2;
const COL_SKU = 4;
const COL_CANT = 6;

/**
 * CSV "Guia; Cliente cc; Caja; Remito; Sku; Descripcion; Cant; SkuCant" → SKU y cantidad de cada contenedor.
 * null si alguna cantidad es ilegible: no se muestra un contenido incompleto como si fuera el total.
 */
export function parsearPackingCantidades(csv: string): Map<string, SkuCantidad[]> | null {
  const salida = new Map<string, SkuCantidad[]>();
  for (const linea of csv.split(/\r?\n/)) {
    const columnas = linea.split(";");
    const contenedor = normalizarCodigo(columnas[COL_CAJA] ?? "");
    const sku = columnas[COL_SKU]?.trim() ?? "";
    if (!contenedor || !sku) continue;
    if (contenedor === "CAJA" && sku.toLowerCase() === "sku") continue;
    const crudo = columnas[COL_CANT]?.trim().replace(",", ".") ?? "";
    const cantidad = Number(crudo);
    if (crudo === "" || !Number.isFinite(cantidad) || cantidad < 0) return null;

    const skus = salida.get(contenedor) ?? [];
    const previo = skus.find((s) => s.sku === sku);
    if (previo) previo.cantidad += Math.round(cantidad);
    else skus.push({ sku, cantidad: Math.round(cantidad) });
    salida.set(contenedor, skus);
  }
  return salida;
}
