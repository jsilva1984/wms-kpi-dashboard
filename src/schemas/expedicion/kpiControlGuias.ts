import { z } from "zod";

import { LocalSchema } from "@/schemas/expedicion/interlocales";

/**
 * CONTRATO — Expedición › KPI de control de guías (permiso único `expedicion.kpi_control_guias`: ver y exportar).
 *
 * Réplica del Excel "Análisis de control de guías por usuario". Sale de los controles de Control de Bultos
 * (incluido el histórico del Panel); no consulta el WMS. Reglas:
 *  - Una guía = un control de una hoja de ruta. El mes es el del inicio, en hora argentina.
 *  - Los controles sin terminar cuentan como guía, pero sus bultos y su tiempo no suman.
 *  - Los incompletos suman como cualquier otro y además se cuentan aparte.
 *  - Bultos = escaneados, no esperados.
 *  - Controles largos (> MINUTOS_LARGO): quedaron abiertos. Sus guías y bultos cuentan siempre; por defecto quedan
 *    fuera del tiempo, y por eso también de los bultos con que se calcula el tiempo por bulto.
 */

/** Tiene que coincidir con el de las RPC. */
export const MINUTOS_LARGO = 60;

export const MesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mes inválido.");

const entero = z.number().int().min(0);
const minutos = z.number().min(0);

/** Lo de un usuario en un mes. */
export const FilaKpiSchema = z.object({
  mes: MesSchema,
  /** Nombre del perfil; en lo importado del Panel, el que traía. Puede haber dos grafías de la misma persona. */
  usuario: z.string(),
  guias: entero,
  /** Terminadas. `guias - conTiempo` = en curso. */
  conTiempo: entero,
  incompletas: entero,
  /** De las terminadas, largas incluidas. */
  bultos: entero,
  /** Con decimales, largas incluidas. */
  minutos,
  /** Parte de lo anterior que corresponde a controles largos. */
  largos: z.object({ guias: entero, bultos: entero, minutos }),
});
export type FilaKpi = z.infer<typeof FilaKpiSchema>;

export const KpiResponseSchema = z.object({ filas: z.array(FilaKpiSchema) });
export type KpiResponse = z.infer<typeof KpiResponseSchema>;

/* ---------------- Detalle (para el Excel) ---------------- */

export const DetalleKpiQuerySchema = z.object({ mes: z.union([MesSchema, z.literal("todos")]) });

export const GuiaKpiSchema = z.object({
  hojaId: z.number().int().positive(),
  hojaFecha: z.iso.date(),
  local: LocalSchema,
  usuario: z.string(),
  /** null = en curso. */
  resultado: z.enum(["completo", "incompleto"]).nullable(),
  escaneados: entero,
  esperados: entero,
  iniciadoEn: z.iso.datetime({ offset: true }),
  finalizadoEn: z.iso.datetime({ offset: true }).nullable(),
});
export type GuiaKpi = z.infer<typeof GuiaKpiSchema>;

export const DetalleKpiResponseSchema = z.object({ guias: z.array(GuiaKpiSchema) });
export type DetalleKpiResponse = z.infer<typeof DetalleKpiResponseSchema>;

export const KPI_CONTROL_API = {
  resumen: "/api/expedicion/kpi-control-guias",
  detalle: "/api/expedicion/kpi-control-guias/detalle",
} as const;

export const kpiControlKeys = { resumen: ["expedicion", "kpi-control-guias"] as const };
