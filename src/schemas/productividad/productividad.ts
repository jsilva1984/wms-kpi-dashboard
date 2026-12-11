import { z } from "zod";

import { EjecucionSchema } from "@/schemas/ingesta/ingesta";

/**
 * CONTRATO — Productividad del CD (módulo "productividad"), Fase 1: datos y actualización.
 *
 * Fuente WMS: `GET indicadores/find_by_productividad` con un grupo por consulta:
 *   grupos=A → ROPA (todo lo que no es B ni C; incluye movimientos sin SKU: guardado, traslados),
 *   grupos=C → SHOES, grupos=B → MATERIALES (MATERIALES EMPAQUE, VIDRIERA, PACKAGING, PROMOCION).
 *   Las filas NO traen marca ni grupo: por tramo se consulta, para cada grupo, el total (marcas="")
 *   y cada marca de `producto/distinct_marca`. "Sin marca" = total − Σ marcas por
 *   (fecha, usuario, tipo_proceso) del mismo grupo (solo si > 0), como en Producción.
 *   `usuario_nombre` ya trae nombre y apellido (ver `nombreUsuarioWms`).
 *
 * Foto del día siguiente (decisión del usuario 2026-12-11):
 *   - Solo se leen días CERRADOS (fecha < hoy AR) que no estén en `productividad_dias`.
 *   - Un día cargado no se vuelve a pisar desde el WMS. Solo el Excel histórico puede
 *     reemplazar datos (por marca + fecha + artículo presentes en el archivo).
 *   - Nada automático: el botón "Actualizar" baja los días pendientes en tramos de
 *     DIAS_POR_TRAMO (un POST por tramo, la UI los encadena y muestra el avance) y, si son
 *     varios, primero muestra una demora estimada (`segundosPorDia` × días).
 *
 * Tablas (supabase/migrations/*_productividad_cd.sql):
 *   productividad_cd        fecha, usuario, marca_id, marca_wms, tipo_proceso, articulo, unidades, origen, ingesta_id
 *   productividad_dias      fecha PK, origen, ingesta_id, cargado_en  (días ya "fotografiados")
 *   ingesta_staging_productividad_cd   staging de una ejecución (modulo 'productividad')
 *   productividad_config    fila única: horario y agrupaciones comunes (se edita en la Fase 3)
 *
 * RPCs:
 *   ingesta_iniciar_productividad(p_desde date, p_hasta date, p_origen 'wms'|'excel') → uuid
 *     wms: máx DIAS_POR_TRAMO_MAX días, todos cerrados y sin cargar. excel: máx 400 días, cerrados.
 *     Permiso `productividad.actualizar` en alguna marca (o admin).
 *   ingesta_cargar_lote(id, 'productividad_cd', filas)   (mismo RPC genérico)
 *   ingesta_confirmar(id, {"productividad_cd": n})        (0 filas permitido: día sin actividad)
 *   productividad_estado_dias() → { primer_dia, ultimo_dia, dias_cargados, pendientes date[], segundos_por_dia }
 *   productividad_cobertura(p_marcas uuid[]) → filas por marca × mes (security invoker, RLS)
 */

const fecha = z.iso.date();

export {
  ARTICULOS,
  ArticuloSchema,
  type Articulo,
  GRUPO_WMS_DE_ARTICULO,
  ETIQUETA_ARTICULO,
  ORIGENES,
  OrigenSchema,
  type Origen,
  MARCA_WMS_SIN_MARCA,
  DIAS_POR_TRAMO,
  DIAS_POR_TRAMO_MAX,
  DIAS_INICIALES_SIN_HISTORIAL,
  SEGUNDOS_POR_DIA_DEFAULT,
  DIAS_PARA_CONFIRMAR,
  FilaProductividadCdSchema,
  type FilaProductividadCd,
} from "@/schemas/productividad/base";
import { ArticuloSchema } from "@/schemas/productividad/base";
import type { Articulo } from "@/schemas/productividad/base";

/** Body de POST /api/ingesta/productividad: un tramo de días consecutivos pendientes. */
export const TramoProductividadSchema = z
  .object({ desde: fecha, hasta: fecha })
  .refine((r) => r.desde <= r.hasta, { message: "desde no puede ser posterior a hasta." });
export type TramoProductividad = z.infer<typeof TramoProductividadSchema>;

/* ---------------- Importar Excel histórico ---------------- */

/**
 * Body de POST /api/productividad/importar-excel. Formato compacto (el archivo puede tener
 * decenas de miles de filas): diccionarios + tuplas
 * [iNombre, fecha 'YYYY-MM-DD', iMarca, iProceso, articulo, unidades].
 * El cliente lee el .xlsx (hojas «Grupo A/B/C»; columnas usuario_nombre, fecha, marca,
 * tipo_proceso, unidades y opcional tipo) con la misma regla que el reporte HTML.
 */
export const FilaExcelCompactaSchema = z.tuple([
  z.number().int().nonnegative(),
  fecha,
  z.number().int().nonnegative(),
  z.number().int().nonnegative(),
  ArticuloSchema,
  z.number().int().nonnegative(),
]);
export const ImportarExcelBodySchema = z.object({
  archivo: z.string().min(1).max(200),
  nombres: z.array(z.string().min(1)).min(1),
  marcas: z.array(z.string().min(1)).min(1),
  procesos: z.array(z.string().min(1)).min(1),
  filas: z.array(FilaExcelCompactaSchema).min(1).max(150_000),
});
export type ImportarExcelBody = z.infer<typeof ImportarExcelBodySchema>;

/** Resumen de lectura del .xlsx en el cliente (para mostrar antes de importar). */
export type HojaLeida = {
  nombre: string;
  estado: "ok" | "ignorada" | "sin filas";
  filas: number;
  duplicadas: number;
  invalidas: number;
  desde: string | null;
  hasta: string | null;
  articulo: Articulo | "según columna TIPO" | null;
};

/* ---------------- Estado de "Actualizar" ---------------- */

/** GET /api/ingesta/productividad/estado */
export const EstadoProductividadResponseSchema = z.object({
  ultimaOk: EjecucionSchema.nullable(),
  enCurso: EjecucionSchema.nullable(),
  ultimoError: EjecucionSchema.nullable(),
  /** Primer y último día "fotografiado" (null si no hay ninguno). */
  primerDia: fecha.nullable(),
  ultimoDia: fecha.nullable(),
  diasCargados: z.number().int().nonnegative(),
  /** Días cerrados sin cargar, ascendente (huecos desde el primer día + hasta ayer AR). */
  pendientes: z.array(fecha),
  /** Promedio medido de las últimas lecturas 'wms' OK (o SEGUNDOS_POR_DIA_DEFAULT). */
  segundosPorDia: z.number().positive(),
  puedeActualizar: z.boolean(),
});
export type EstadoProductividadResponse = z.infer<typeof EstadoProductividadResponseSchema>;

/* ---------------- Cobertura ---------------- */

/** Una fila por marca × mes (jornadas = pares usuario-fecha distintos). */
export const FilaCoberturaSchema = z.object({
  marcaId: z.uuid(),
  mes: z.string().regex(/^\d{4}-\d{2}$/),
  jornadas: z.number().int().nonnegative(),
  procesos: z.number().int().nonnegative(),
  dias: z.number().int().nonnegative(),
  unidades: z.number().int().nonnegative(),
  origen: z.enum(["wms", "excel", "mixto"]),
});
export type FilaCobertura = z.infer<typeof FilaCoberturaSchema>;

/** GET /api/productividad/cobertura */
export const CoberturaResponseSchema = z.object({ filas: z.array(FilaCoberturaSchema) });
export type CoberturaResponse = z.infer<typeof CoberturaResponseSchema>;

/* ---------------- Endpoints y query keys ---------------- */

export const PRODUCTIVIDAD_API = {
  /** POST `TramoProductividad` → `Ejecucion` (200) o `IngestaError`. */
  actualizar: "/api/ingesta/productividad",
  /** GET `EstadoProductividadResponse`. */
  estado: "/api/ingesta/productividad/estado",
  /** POST `ImportarExcelBody` → `Ejecucion` (200) o `IngestaError`. */
  importarExcel: "/api/productividad/importar-excel",
  /** GET `CoberturaResponse` (marcas del usuario; `?marca=<id>` opcional). */
  cobertura: "/api/productividad/cobertura",
} as const;

export const productividadKeys = {
  all: ["productividad"] as const,
  estado: () => ["productividad", "estado"] as const,
  cobertura: (marca: string) => ["productividad", "cobertura", marca] as const,
};
