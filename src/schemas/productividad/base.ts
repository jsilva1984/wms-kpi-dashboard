import { z } from "zod";

/**
 * Tipos base de Productividad del CD sin dependencias (los importa también
 * `src/schemas/ingesta/ingesta.ts` para la tabla de carga; evita el ciclo con `EjecucionSchema`).
 * Contrato completo: `src/schemas/productividad/productividad.ts`.
 */

const fecha = z.iso.date();

/* ---------------- Dominio ---------------- */

/** Tipo de artículo. En el WMS: A = ROPA, C = SHOES, B = MATERIALES. */
export const ARTICULOS = ["ROPA", "SHOES", "MATERIALES"] as const;
export const ArticuloSchema = z.enum(ARTICULOS);
export type Articulo = z.infer<typeof ArticuloSchema>;

export const GRUPO_WMS_DE_ARTICULO = {
  ROPA: "A",
  SHOES: "C",
  MATERIALES: "B",
} as const satisfies Record<Articulo, string>;

export const ETIQUETA_ARTICULO: Record<Articulo, string> = {
  ROPA: "Ropa",
  SHOES: "Shoes",
  MATERIALES: "Materiales",
};

export const ORIGENES = ["wms", "excel"] as const;
export const OrigenSchema = z.enum(ORIGENES);
export type Origen = z.infer<typeof OrigenSchema>;

/** Marca reservada del remanente total − Σ marcas (misma que Producción). */
export const MARCA_WMS_SIN_MARCA = "__SIN_MARCA__";

/** Días por POST de "Actualizar" (la UI parte los pendientes en tramos consecutivos). */
export const DIAS_POR_TRAMO = 3;
/** Tope que valida el RPC para origen 'wms'. */
export const DIAS_POR_TRAMO_MAX = 7;
/** Sin ningún día cargado, "Actualizar" propone los últimos N días cerrados. */
export const DIAS_INICIALES_SIN_HISTORIAL = 7;
/** Estimación inicial hasta tener ejecuciones medidas. */
export const SEGUNDOS_POR_DIA_DEFAULT = 45;
/** Desde cuántos días pendientes la UI pide confirmar con la demora estimada. */
export const DIAS_PARA_CONFIRMAR = 2;

/* ---------------- Ingesta (staging) ---------------- */

/** Fila de carga = columnas de `ingesta_staging_productividad_cd` (snake_case). */
export const FilaProductividadCdSchema = z.object({
  fecha,
  /** Nombre limpio del operario (espacios colapsados, mayúsculas). */
  usuario: z.string().min(1),
  /** Marca del WMS tal cual, o MARCA_WMS_SIN_MARCA. */
  marca_wms: z.string().min(1),
  /** Tipo crudo del WMS en mayúsculas (PICKING ECOM, GUARDADO, …). */
  tipo_proceso: z.string().min(1),
  articulo: ArticuloSchema,
  unidades: z.number().int().nonnegative(),
});
export type FilaProductividadCd = z.infer<typeof FilaProductividadCdSchema>;

