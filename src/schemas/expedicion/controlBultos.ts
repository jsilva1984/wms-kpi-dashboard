import { z } from "zod";

import { LocalSchema } from "@/schemas/expedicion/interlocales";

/**
 * CONTRATO — Expedición › Control de Bultos (celular) e Histórico de Escaneos (doc §4.7). No escribe en el WMS.
 *
 * Se escanea el código de una hoja de ruta (HDR-<id>) y después cada caja (guías) o etiqueta (interlocales). Reglas:
 *  - Solo hojas impresas. Hay un control por versión de la hoja: si la hoja se modifica y se reimprime, empieza otro.
 *  - Un control abierto o cerrado con faltante se retoma donde quedó. Uno completo no se vuelve a abrir.
 *  - Los bultos esperados quedan copiados al empezar. Los códigos se comparan sin distinguir mayúsculas.
 *  - El celular resuelve cada lectura solo, sin esperar al servidor, y las manda en tandas. Cada lectura lleva un `id`
 *    (UUID) propio: reenviarla no la duplica. El servidor la clasifica de nuevo (nuevo / repetido / ajeno).
 *  - Dos celulares pueden controlar la misma hoja: cada respuesta trae todo lo escaneado hasta el momento.
 *  - Terminar con bultos sin escanear pide confirmación (`aceptarFaltante`).
 */

export const MAX_LECTURAS_POR_ENVIO = 500;
export const MAX_DIAS_ESCANEOS = 62;

const entero = z.number().int().min(0);
const id = z.number().int().positive();
const instante = z.iso.datetime({ offset: true });

/** "HDR-12" (sin distinguir mayúsculas, con espacios alrededor) → 12; otra cosa → null. */
export function hojaDeCodigo(codigo: string): number | null {
  const n = Number(/^HDR-(\d{1,15})$/i.exec(codigo.trim())?.[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Forma en que se comparan dos códigos de bulto. */
export const claveBulto = (codigo: string): string => codigo.trim().toUpperCase();

export const TipoBultoSchema = z.enum(["interlocal", "guia"]);
export type TipoBulto = z.infer<typeof TipoBultoSchema>;
/** Va delante de `referencia`: "Mov. 5101", "Guía 111902". */
export const ETIQUETA_TIPO_BULTO: Record<TipoBulto, string> = { interlocal: "Mov.", guia: "Guía" };

/* ---------------- Control de Bultos (permiso expedicion.control_bultos) ---------------- */

export const BultoControlSchema = z.object({
  codigo: z.string(),
  tipo: TipoBultoSchema,
  /** N° de movimiento o de guía. */
  referencia: z.string(),
  escaneado: z.boolean(),
});
export type BultoControl = z.infer<typeof BultoControlSchema>;

export const ControlSchema = z.object({
  id,
  hojaId: id,
  hojaFecha: z.iso.date(),
  local: LocalSchema,
  /** Ya existía: sigue donde quedó. */
  retomado: z.boolean(),
  /** Lo que no se puede controlar con el lector (p. ej. la guía trae menos códigos que cajas). */
  avisos: z.array(z.string()),
  /** En el orden de la hoja. */
  bultos: z.array(BultoControlSchema).min(1),
});
export type Control = z.infer<typeof ControlSchema>;

export const ControlAbiertoSchema = z.object({
  id,
  hojaId: id,
  local: LocalSchema,
  iniciadoEn: instante,
  escaneados: entero,
  esperados: entero,
});
export type ControlAbierto = z.infer<typeof ControlAbiertoSchema>;

/** GET control-bultos — los que empezó el usuario y no terminó, más nuevos primero. */
export const AbiertosResponseSchema = z.object({ abiertos: z.array(ControlAbiertoSchema) });
export type AbiertosResponse = z.infer<typeof AbiertosResponseSchema>;

/** POST control-bultos → `Control`. Si faltan los códigos de alguna guía, el servidor los lee del WMS. */
export const IniciarControlBodySchema = z.object({ hoja: id });

export const LecturaSchema = z.object({
  id: z.uuid(),
  codigo: z.string().trim().min(1).max(100),
  leidoEn: instante,
});
export type Lectura = z.infer<typeof LecturaSchema>;
const lecturas = z.array(LecturaSchema).max(MAX_LECTURAS_POR_ENVIO, `Hasta ${MAX_LECTURAS_POR_ENVIO} lecturas por envío.`);

/** Todos los códigos escaneados del control, por cualquier celular. */
const escaneados = z.array(z.string());

/** POST control-bultos/[id]/lecturas. CONFLICTO = ya se cerró o la hoja cambió: hay que volver a escanear la hoja. */
export const LecturasBodySchema = z.object({ lecturas: lecturas.min(1) });
export const LecturasResponseSchema = z.object({ escaneados });
export type LecturasResponse = z.infer<typeof LecturasResponseSchema>;

export const ResultadoControlSchema = z.enum(["completo", "incompleto"]);
export type ResultadoControl = z.infer<typeof ResultadoControlSchema>;

/** POST control-bultos/[id]/finalizar — con las lecturas que falten mandar. */
export const FinalizarControlBodySchema = z.object({ lecturas, aceptarFaltante: z.boolean() });
export const FinalizarControlResponseSchema = z.object({
  /** null = faltan bultos y no se aceptó: sigue abierto (las lecturas igual quedaron guardadas). */
  resultado: ResultadoControlSchema.nullable(),
  escaneados,
});
export type FinalizarControlResponse = z.infer<typeof FinalizarControlResponseSchema>;

/* ---------------- Histórico de Escaneos (permiso expedicion.historico_escaneos) ---------------- */

export const EscaneoSchema = z.object({
  id,
  hojaId: id,
  hojaFecha: z.iso.date(),
  local: LocalSchema,
  iniciadoPor: z.string().nullable(),
  iniciadoEn: instante,
  finalizadoEn: instante.nullable(),
  /** null = sin terminar. */
  resultado: ResultadoControlSchema.nullable(),
  avisos: z.array(z.string()),
  bultos: z.array(
    z.object({
      codigo: z.string(),
      tipo: TipoBultoSchema,
      referencia: z.string(),
      /** null = no se escaneó. */
      leidoEn: instante.nullable(),
      leidoPor: z.string().nullable(),
    }),
  ),
  /** Códigos escaneados que no eran de la hoja, en orden de lectura. */
  ajenos: z.array(z.object({ codigo: z.string(), leidoEn: instante, leidoPor: z.string().nullable() })),
});
export type Escaneo = z.infer<typeof EscaneoSchema>;

/** GET /api/expedicion/escaneos?desde=&hasta= — por día (argentino) de inicio, los más nuevos primero. */
export const EscaneosQuerySchema = z
  .object({ desde: z.iso.date("Falta la fecha desde."), hasta: z.iso.date("Falta la fecha hasta.") })
  .refine((q) => q.desde <= q.hasta, "La fecha desde es posterior a la fecha hasta.")
  .refine(
    (q) => (Date.parse(q.hasta) - Date.parse(q.desde)) / 86_400_000 <= MAX_DIAS_ESCANEOS,
    `Elegí un rango de hasta ${MAX_DIAS_ESCANEOS} días.`,
  );
export const EscaneosResponseSchema = z.object({ escaneos: z.array(EscaneoSchema) });
export type EscaneosResponse = z.infer<typeof EscaneosResponseSchema>;

/* ---------------- Errores y rutas ---------------- */

/** CONFLICTO: hoja sin imprimir, anulada o cambiada, control completo o cerrado. WMS: no se pudo leer una guía. */
export const ErrorControlSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "CONFLICTO", "WMS", "ERROR"]),
  mensaje: z.string(),
});

export const CONTROL_API = {
  base: "/api/expedicion/control-bultos",
  lecturas: (n: number) => `/api/expedicion/control-bultos/${n}/lecturas`,
  finalizar: (n: number) => `/api/expedicion/control-bultos/${n}/finalizar`,
  escaneos: "/api/expedicion/escaneos",
};
export const controlKeys = {
  todo: ["expedicion", "control-bultos"] as const,
  abiertos: ["expedicion", "control-bultos", "abiertos"] as const,
  escaneos: (desde: string, hasta: string) => ["expedicion", "control-bultos", "escaneos", desde, hasta] as const,
};
