import { z } from "zod";

/**
 * CONTRATO F6 — Producción por Proceso por marca (spec §8, adaptado).
 *
 * Fuente: WMS `GET indicadores/find_by_productividad` (pantalla Indicadores > Productividad):
 *   params fechaDesde, fechaHasta (YYYY-MM-DD, rango), usuarioId="", value="TODAS", grupos="A,C",
 *   marcas ("" = todas | "CHEEKY"), page=1, start=0, limit=5000. Respuesta: array plano de filas
 *   { fecha, usuario_nombre, usuario_apellido, tipo_proceso, unidades, porcentaje, ... }.
 *   Lista de marcas del WMS: `GET producto/distinct_marca` (array de strings u objetos con un string).
 *
 * Ingesta (a demanda, módulo "produccion" en `ingesta_ejecuciones`):
 *   - "Actualizar desde WMS" (permiso produccion.actualizar): rango = día hábil anterior .. hoy (AR).
 *   - "Importar" (permiso produccion.importar): rango elegido, máx 7 días por llamada (la UI parte
 *     rangos más largos, hasta 31 días). Sin Excel: el Excel no trae marca.
 *   - Por rango: 1 consulta sin marca (total) + 1 por cada marca del WMS (hasta 3 en paralelo).
 *     Se agrega por (fecha, usuario, tipo_proceso). "Sin marca" = total − Σ marcas (> 0).
 *     Marca del WMS no dada de alta → "Sin seller" + aviso (sellers_desconocidos).
 *   - Reemplaza en una transacción TODAS las filas de `productividad` con fecha dentro del rango.
 *
 * Lectura (permiso produccion.resumen): agregados SQL security invoker por (fecha, tipo mapeado)
 * sobre las marcas del usuario; INGRESO excluido; DEVOLUCIONES + SEPARACION → REMANENTES;
 * usuarios únicos = distintos (trim + mayúsculas) dentro de la fecha y tipo mapeado.
 */

const fecha = z.iso.date();

/* ---------------- Ingesta ---------------- */

/** Fila de carga (snake_case = columnas de staging `ingesta_staging_productividad`). */
export const FilaProductividadSchema = z.object({
  fecha,
  /** `trim(nombre + " " + apellido)` en mayúsculas; "SIN USUARIO" si viene vacío. */
  usuario: z.string().min(1),
  /** Tipo crudo del WMS en mayúsculas (CARGA INICIAL, GUARDADO, INGRESO, DEVOLUCIONES, SEPARACION…). */
  tipo_proceso: z.string().min(1),
  cantidad: z.number().int().nonnegative(),
  /** razon social / marca del WMS tal cual; "__SIN_MARCA__" para el remanente calculado. */
  marca_wms: z.string().min(1),
});
export type FilaProductividad = z.infer<typeof FilaProductividadSchema>;

export const MARCA_WMS_SIN_MARCA = "__SIN_MARCA__";
export const DIAS_MAX_POR_IMPORTACION = 7;
export const DIAS_MAX_IMPORTAR = 31;

/** Body de POST /api/ingesta/produccion. Sin body = día hábil anterior .. hoy. */
export const RangoProduccionSchema = z
  .object({ desde: fecha, hasta: fecha })
  .refine((r) => r.desde <= r.hasta, { error: "La fecha desde no puede ser posterior a la fecha hasta." });
export type RangoProduccion = z.infer<typeof RangoProduccionSchema>;

/* ---------------- Resumen (§8.2) ---------------- */

/** Query de GET /api/produccion/resumen. Sin fechas = todo el histórico. */
export const FiltrosProduccionSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
});
export type FiltrosProduccion = z.infer<typeof FiltrosProduccionSchema>;

export const FilaProduccionSchema = z.object({
  fecha,
  /** Ya mapeado (REMANENTES, PICKING ECOM, …). */
  tipoProceso: z.string(),
  cantidad: z.number().int(),
  usuariosUnicos: z.number().int().nonnegative(),
});
export type FilaProduccion = z.infer<typeof FilaProduccionSchema>;

/** GET /api/produccion/resumen — orden: fecha desc y dentro de la fecha por ORDEN_PROCESOS (otros al final, alfabético). */
export const ResumenProduccionResponseSchema = z.object({
  filas: z.array(FilaProduccionSchema),
  /** Fechas con datos de las marcas habilitadas, asc (para el selector de semanas). */
  fechasDisponibles: z.array(fecha),
});
export type ResumenProduccionResponse = z.infer<typeof ResumenProduccionResponseSchema>;

/* ---------------- Endpoints y keys ---------------- */

export const PRODUCCION_API = {
  resumen: "/api/produccion/resumen",
  /** POST con `RangoProduccion` (Importar) o sin body (Actualizar). Responde `Ejecucion` (contrato de ingesta). */
  ingesta: "/api/ingesta/produccion",
  estado: "/api/ingesta/produccion/estado",
} as const;

export const produccionKeys = {
  todo: ["datos", "produccion"] as const,
  resumen: (marca: string, f: FiltrosProduccion) => ["datos", "produccion", "resumen", marca, f] as const,
};
