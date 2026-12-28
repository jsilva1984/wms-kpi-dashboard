import { z } from "zod";

/**
 * CONTRATO — Expedición › Para imprimir y Guías impresas (doc §3). Todo por endpoint del WMS, sin Agente.
 *
 * Circuito:
 *  1. "Actualizar" lee las guías del WMS y guarda la foto en `expedicion_guias` (POST actualizar). El WMS no registra
 *     qué se imprimió (fecha_impresion viene vacía): eso lo lleva el tablero.
 *  2. POST pdf arma UN documento por pedido: por cada guía, sus copias de guía y después sus remitos.
 *  3. Imprime el navegador. POST resultado registra cómo salió: solo "ok" pasa la guía a Guías impresas.
 *
 * Reglas:
 *  - ECOM no pasa por este circuito. CLIENTE no lleva remito (sale de GACI).
 *  - Solo guías creadas desde `desde` (día de la puesta en producción).
 *  - Copias de guía: parámetro CANT_GUIA_<TIPO> del WMS. Remito: siempre 1 (con más, el PDF del WMS sale mal).
 *  - Caja de insumos = TODOS sus SKU están en `insumos_skus`. Solo PROPIO; en el resto los bultos quedan en null.
 *  - Sin COT (estado distinto de DP_COT_OK) el papel sale "NO DEFINITIVA": se puede imprimir, con aviso.
 */

export const ESTADO_COT_OK = "DP_COT_OK";
export const TIPO_EXCLUIDO = "ECOM";
export const SIN_GRUPO = "SIN GRUPO";
/** Guías por documento: acota el tiempo y el tamaño de la respuesta. */
export const MAX_GUIAS_PDF = 25;
export const MAX_GUIAS_RESULTADO = 500;
/** Guías impresas muestra las últimas. */
export const MAX_IMPRESAS = 500;

/** ¿La guía lleva remito del WMS? */
export const llevaRemito = (tipo: string): boolean => tipo.toUpperCase() !== "CLIENTE";
export const cotOk = (estado: string): boolean => estado === ESTADO_COT_OK;

const entero = z.number().int().min(0);
const instante = z.iso.datetime({ offset: true });

export const GuiaSchema = z.object({
  cabId: z.number().int().positive(),
  numero: z.number().int().positive(),
  tipo: z.string(),
  /** "1497 DISTRITO ARCOS", como lo manda el WMS. */
  cliente: z.string(),
  /** Grupos de clientes que rigen hoy (con el temporal activo). Vacío = SIN GRUPO. */
  grupos: z.array(z.string()),
  transporte: z.string().nullable(),
  estado: z.string(),
  cajas: entero,
  unidades: entero,
  /** null = no aplica (no es PROPIO) o todavía no se leyó el packing list. */
  bultosInsumos: entero.nullable(),
  bultosProducto: entero.nullable(),
  creadaEn: instante,
  /** Copias de guía del WMS para su tipo; null = falta leerlas (actualizar). */
  copias: z.number().int().positive().nullable(),
  /** Última impresión registrada; null = para imprimir. */
  impresaEn: instante.nullable(),
  impresaPor: z.string().nullable(),
  /** La última marca fue "Marcar como impresas", no una impresión. */
  aMano: z.boolean(),
  veces: entero,
  /** Motivo de la última impresión fallida, si no hubo una correcta después. */
  ultimoError: z.string().nullable(),
});
export type Guia = z.infer<typeof GuiaSchema>;

export const VistaGuiasSchema = z.enum(["imprimir", "impresas"]);
export type VistaGuias = z.infer<typeof VistaGuiasSchema>;

/** GET ?vista= — imprimir: más nuevas primero. impresas: última impresión primero, hasta MAX_IMPRESAS. */
export const GuiasResponseSchema = z.object({
  guias: z.array(GuiaSchema),
  impresasHoy: entero,
  /** Fecha desde la que se listan guías (YYYY-MM-DD). */
  desde: z.iso.date(),
  /** Última lectura completa del WMS; null = nunca. */
  actualizadoEn: instante.nullable(),
  puedeMarcar: z.boolean(),
});
export type GuiasResponse = z.infer<typeof GuiasResponseSchema>;

/** POST actualizar (sin cuerpo). `sinPacking`: guías PROPIO cuyo packing list no se llegó a leer. */
export const ActualizarGuiasResponseSchema = z.object({ guias: entero, nuevas: entero, sinPacking: entero });
export type ActualizarGuiasResponse = z.infer<typeof ActualizarGuiasResponseSchema>;

const cabIds = (max: number) =>
  z
    .array(z.number().int().positive())
    .min(1, "Elegí al menos una guía.")
    .max(max, `Hasta ${max} guías por vez.`)
    .refine((v) => new Set(v).size === v.length, "Hay guías repetidas.");

/** POST pdf → application/pdf, en el orden recibido. Sin `reimpresion`, una guía ya impresa responde 409 YA_IMPRESA. */
export const PdfGuiasBodySchema = z.object({ cabIds: cabIds(MAX_GUIAS_PDF), reimpresion: z.boolean() });
export type PdfGuiasBody = z.infer<typeof PdfGuiasBodySchema>;

/** POST resultado → { registradas }. "manual" = Marcar como impresas (permiso expedicion.marcar_impresas). */
export const ResultadoGuiasBodySchema = z
  .object({
    cabIds: cabIds(MAX_GUIAS_RESULTADO),
    tipo: z.enum(["impresion", "reimpresion", "manual"]),
    resultado: z.enum(["ok", "error"]),
    mensaje: z.string().trim().max(1000).nullable(),
  })
  .refine((b) => b.tipo !== "manual" || b.resultado === "ok", "Una marca manual siempre es correcta.");
export type ResultadoGuiasBody = z.infer<typeof ResultadoGuiasBodySchema>;
export const ResultadoGuiasResponseSchema = z.object({ registradas: entero });

export const ErrorGuiasSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "YA_IMPRESA", "WMS", "ERROR"]),
  mensaje: z.string(),
});

export const GUIAS_API = {
  base: "/api/expedicion/guias",
  actualizar: "/api/expedicion/guias/actualizar",
  pdf: "/api/expedicion/guias/pdf",
  resultado: "/api/expedicion/guias/resultado",
};
export const guiasKeys = {
  todo: ["expedicion", "guias"] as const,
  vista: (v: VistaGuias) => ["expedicion", "guias", v] as const,
};
