import { z } from "zod";

/**
 * CONTRATO — Precios. Llevar mercadería al sector de precios sin Agente, todo por endpoint del WMS:
 *  1. Se cargan SKU (escáner USB o pegado). Los repetidos se suman: cantidad = cantidad de lecturas.
 *  2. Validar: por cada SKU, la PT MÁS NUEVA (por fecha del contenedor) que tiene stock de ese SKU, tenga o no
 *     la marca de ingreso (`pallet/find_by_paginated?sku=&tipo=PT` + `pallet/{id}/stock`).
 *  3. Transferir: lo seleccionado, de su PT a una PA que se pide antes (`pallet/find_by_paginated?numero=`), con
 *     `POST wms/transferir_sku` (opción 6 "Transfer.SKU/EAN" de la handheld), un SKU por llamada, con el
 *     usuario del WMS del tablero. Cada transferencia queda registrada en `precios_transferencias`.
 *
 * Decisiones del usuario (21/12/2026): usuario del tablero; cantidad editable, 1 por defecto; los SKU repetidos
 * se suman; la etiqueta escaneada trae el SKU (no el EAN).
 */

export const PERMISO_PRECIOS = "precios.transferir" as const;

/** SKU distintos por validación / transferencia. */
export const MAX_SKU_PRECIOS = 300;
export const MAX_CANTIDAD_SKU = 100_000;
export const MAX_HISTORIAL_PRECIOS = 200;

/** SKU tal como lo usa el WMS: sin espacios y en mayúsculas (la handheld también lo pasa a mayúsculas). */
export const normalizarSku = (s: string): string => s.trim().toUpperCase();

/** Número de contenedor normalizado ("pa1598227 " → "PA1598227"). */
export const normalizarContenedor = (s: string): string => s.trim().toUpperCase();

const sku = z
  .string()
  .transform(normalizarSku)
  .pipe(z.string().min(1, { error: "SKU vacío." }).max(60, { error: "SKU demasiado largo." }));
const contenedor = z
  .string()
  .transform(normalizarContenedor)
  .pipe(z.string().regex(/^[A-Z]{2}\d{1,12}$/, { error: "Número de contenedor inválido." }));
const cantidad = z
  .number()
  .int({ error: "La cantidad tiene que ser un número entero." })
  .min(1, { error: "La cantidad mínima es 1." })
  .max(MAX_CANTIDAD_SKU);

const sinRepetidos = <T extends { sku: string }>(items: T[]) => new Set(items.map((i) => i.sku)).size === items.length;

/* ---------------- Validar ---------------- */

/** POST /api/precios/validar */
export const ValidarPreciosBodySchema = z.object({
  items: z
    .array(z.object({ sku, cantidad }))
    .min(1, { error: "Cargá al menos un SKU." })
    .max(MAX_SKU_PRECIOS, { error: `Máximo ${MAX_SKU_PRECIOS} SKU por validación.` })
    .refine(sinRepetidos, { error: "Hay SKU repetidos." }),
});
export type ValidarPreciosBody = z.input<typeof ValidarPreciosBodySchema>;

/** La PT de la que se toma el SKU. */
export const PtDisponibleSchema = z.object({
  palletId: z.number().int().positive(),
  numero: z.string(),
  /** Unidades del SKU disponibles en la PT (unidades − planificadas, nunca negativo). */
  disponibles: z.number().int().min(0),
  estado: z.string().nullable(),
  ubicacion: z.string().nullable(),
  /** Fecha del contenedor en el WMS (ISO), la que define cuál es la más nueva. */
  fecha: z.string().nullable(),
});
export type PtDisponible = z.infer<typeof PtDisponibleSchema>;

/**
 * Resultado de validar un SKU. `pts` trae como mucho una PT: la más nueva con stock del SKU (decisión del
 * usuario 22/12/2026: no importa la marca de ingreso, siempre una PT y siempre la más nueva).
 *  - ok: hay una PT con stock del SKU.
 *  - sin_pt: ninguna PT tiene stock del SKU.
 *  - error: el WMS falló al consultar ese SKU (`mensaje`).
 */
export const SkuValidadoSchema = z.object({
  sku: z.string(),
  cantidad: cantidad,
  resultado: z.enum(["ok", "sin_pt", "error"]),
  pts: z.array(PtDisponibleSchema),
  mensaje: z.string().nullable(),
});
export type SkuValidado = z.infer<typeof SkuValidadoSchema>;

export const ValidarPreciosResponseSchema = z.object({
  items: z.array(SkuValidadoSchema),
  validadoEn: z.iso.datetime({ offset: true }),
});
export type ValidarPreciosResponse = z.infer<typeof ValidarPreciosResponseSchema>;

/* ---------------- PA de destino ---------------- */

/** GET /api/precios/pa?numero=PA… — datos del contenedor de destino. 404 si no existe. */
export const PaDestinoResponseSchema = z.object({
  palletId: z.number().int().positive(),
  numero: z.string(),
  tipo: z.string().nullable(),
  /** Solo se puede transferir a contenedores tipo PA. */
  esPa: z.boolean(),
  cliente: z.string().nullable(),
  ubicacion: z.string().nullable(),
  estado: z.string().nullable(),
});
export type PaDestinoResponse = z.infer<typeof PaDestinoResponseSchema>;

/* ---------------- Transferir ---------------- */

/** POST /api/precios/transferir — una llamada a `wms/transferir_sku` por item, en orden; nunca se reintenta. */
export const TransferirPreciosBodySchema = z.object({
  pa: contenedor,
  items: z
    .array(z.object({ sku, pt: contenedor, cantidad }))
    .min(1, { error: "No hay nada seleccionado para transferir." })
    .max(MAX_SKU_PRECIOS, { error: `Máximo ${MAX_SKU_PRECIOS} SKU por transferencia.` })
    .refine(sinRepetidos, { error: "Hay SKU repetidos." }),
});
export type TransferirPreciosBody = z.input<typeof TransferirPreciosBodySchema>;

export const ResultadoTransferenciaSchema = z.object({
  sku: z.string(),
  pt: z.string(),
  cantidad: z.number().int(),
  ok: z.boolean(),
  /** Mensajes del WMS (unidos) o el error de conexión; null si salió sin mensajes. */
  mensaje: z.string().nullable(),
});
export type ResultadoTransferencia = z.infer<typeof ResultadoTransferenciaSchema>;

export const TransferirPreciosResponseSchema = z.object({
  pa: z.string(),
  resultados: z.array(ResultadoTransferenciaSchema),
  transferidas: z.number().int().min(0),
  fallidas: z.number().int().min(0),
  /** Unidades transferidas OK. */
  unidades: z.number().int().min(0),
  /** false si no se pudo guardar el registro en el tablero (las transferencias del WMS igual se hicieron). */
  registrado: z.boolean(),
});
export type TransferirPreciosResponse = z.infer<typeof TransferirPreciosResponseSchema>;

/* ---------------- Historial ---------------- */

export const TransferenciaRegistradaSchema = z.object({
  id: z.number().int(),
  sku: z.string(),
  pt: z.string(),
  pa: z.string(),
  cantidad: z.number().int(),
  ok: z.boolean(),
  mensaje: z.string().nullable(),
  creadoPor: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
});
export type TransferenciaRegistrada = z.infer<typeof TransferenciaRegistradaSchema>;

/** GET /api/precios/transferencias — últimas MAX_HISTORIAL_PRECIOS. */
export const HistorialPreciosResponseSchema = z.object({
  transferencias: z.array(TransferenciaRegistradaSchema),
});
export type HistorialPreciosResponse = z.infer<typeof HistorialPreciosResponseSchema>;

/* ---------------- Errores ---------------- */

export const ErrorPreciosSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "WMS", "ERROR"]),
  mensaje: z.string(),
});
export type ErrorPrecios = z.infer<typeof ErrorPreciosSchema>;

export const PRECIOS_API = {
  validar: "/api/precios/validar",
  pa: (numero: string) => `/api/precios/pa?numero=${encodeURIComponent(numero)}`,
  transferir: "/api/precios/transferir",
  historial: "/api/precios/transferencias",
} as const;

export const preciosKeys = {
  historial: ["precios", "historial"] as const,
  pa: (numero: string) => ["precios", "pa", numero] as const,
};
