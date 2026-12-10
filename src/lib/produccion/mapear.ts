// Solo servidor.

import { z } from "zod";

import { EnteroPgSchema } from "@/lib/noecom/mapear";
import { rangoProceso } from "@/lib/reglas/produccion";
import type { FilaProduccion } from "@/schemas/produccion/produccion";

/**
 * Filas crudas de `produccion_resumen` / `produccion_fechas` validadas y mapeadas al contrato.
 * Bigint de PostgREST (number o string) → `Number()` vía `EnteroPgSchema`.
 */

/** `produccion_resumen(p_marcas, p_desde, p_hasta)` → (fecha, tipo_proceso, cantidad, usuarios_unicos). */
export const ResumenProduccionRowSchema = z
  .object({
    fecha: z.iso.date(),
    tipo_proceso: z.string(),
    cantidad: EnteroPgSchema,
    usuarios_unicos: EnteroPgSchema,
  })
  .transform(
    (r): FilaProduccion => ({
      fecha: r.fecha,
      tipoProceso: r.tipo_proceso,
      cantidad: r.cantidad,
      usuariosUnicos: r.usuarios_unicos,
    }),
  );

/** `produccion_fechas(p_marcas)` → jsonb array de fechas; null = sin filas. Asc, únicas, sin null. */
export const FechasProduccionRpcSchema = z
  .array(z.iso.date().nullable())
  .nullable()
  .transform((v) => [...new Set((v ?? []).filter((f): f is string => f !== null))].sort());

/** Orden del Resumen: fecha desc; dentro de la fecha por ORDEN_PROCESOS y luego alfabético. Puro. */
export function ordenarFilasProduccion(filas: readonly FilaProduccion[]): FilaProduccion[] {
  return [...filas].sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) ||
      rangoProceso(a.tipoProceso) - rangoProceso(b.tipoProceso) ||
      a.tipoProceso.localeCompare(b.tipoProceso, "es"),
  );
}
