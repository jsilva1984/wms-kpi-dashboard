// Solo servidor.

import { z } from "zod";

import { EnteroPgSchema } from "@/lib/noecom/mapear";
import {
  FilaCoberturaSchema,
  SEGUNDOS_POR_DIA_DEFAULT,
  type FilaCobertura,
} from "@/schemas/productividad/productividad";

/**
 * Respuestas crudas de las RPCs de Productividad del CD (snake_case) validadas y mapeadas
 * al contrato (camelCase). Bigint de PostgREST (number o string) → `Number()`.
 */

/** `productividad_estado_dias()` → jsonb. */
export const EstadoDiasRpcSchema = z
  .object({
    primer_dia: z.iso.date().nullable(),
    ultimo_dia: z.iso.date().nullable(),
    dias_cargados: EnteroPgSchema,
    pendientes: z.array(z.iso.date()).nullable(),
    segundos_por_dia: z.union([z.number(), z.string()]).nullable(),
  })
  .transform((r) => {
    const seg = r.segundos_por_dia === null ? Number.NaN : Number(r.segundos_por_dia);
    return {
      primerDia: r.primer_dia,
      ultimoDia: r.ultimo_dia,
      diasCargados: r.dias_cargados,
      // La RPC ya los ordena; se reordena por las dudas.
      pendientes: [...(r.pendientes ?? [])].sort(),
      // Sin medición válida (0, negativo o ilegible) → estimación por defecto.
      segundosPorDia: Number.isFinite(seg) && seg > 0 ? seg : SEGUNDOS_POR_DIA_DEFAULT,
    };
  });

/** Fila de `productividad_cobertura(p_marcas)`. */
export const CoberturaRowSchema = z
  .object({
    marca_id: z.string(),
    mes: z.string(),
    jornadas: EnteroPgSchema,
    procesos: EnteroPgSchema,
    dias: EnteroPgSchema,
    unidades: EnteroPgSchema,
    origen: FilaCoberturaSchema.shape.origen,
  })
  .transform(
    (r): FilaCobertura => ({
      marcaId: r.marca_id,
      mes: r.mes,
      jornadas: r.jornadas,
      procesos: r.procesos,
      dias: r.dias,
      unidades: r.unidades,
      origen: r.origen,
    }),
  );
