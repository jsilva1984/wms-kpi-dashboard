import { z } from "zod";

/**
 * CONTRATO — Expedición › Etiquetas (doc §4.4). Etiquetas en blanco con un código de barras correlativo
 * `interlocal-NNNNN` (5 dígitos con ceros) para pegar en cada bulto. Reemplaza la pestaña del Panel sin Agente:
 * el servidor reserva los números (nunca se repiten) y el navegador imprime en la Zebra con Browser Print
 * (`src/lib/exportaciones/zebra.ts` + `useImpresoraZebra`).
 *
 * Decisiones del usuario (18/12/2026):
 *  - La primera etiqueta del tablero es interlocal-03724 (la última del Panel fue la 03723).
 *  - Hasta 500 etiquetas por impresión (el Panel permitía 200).
 *  - El ZPL es idéntico al del Panel (2 códigos por etiqueta física de 10×15, Code128 + texto ^A0N,90,75).
 *  - Mejora: un lote se puede reimprimir con los MISMOS números (no se gastan nuevos).
 */

export const PREFIJO_ETIQUETA = "interlocal-";
export const DIGITOS_ETIQUETA = 5;
export const PRIMERA_ETIQUETA_TABLERO = 3724;
export const MAX_ETIQUETAS_POR_LOTE = 500;
export const ETIQUETAS_POR_HOJA = 2;
export const MAX_HISTORIAL = 300;

/** `interlocal-03724` */
export const textoEtiqueta = (numero: number): string => `${PREFIJO_ETIQUETA}${String(numero).padStart(DIGITOS_ETIQUETA, "0")}`;
/** Textos de `desde` a `hasta` (inclusive). */
export const textosDeLote = (desde: number, hasta: number): string[] =>
  Array.from({ length: Math.max(0, hasta - desde + 1) }, (_, i) => textoEtiqueta(desde + i));

export const EstadoLoteSchema = z.enum(["pendiente", "impreso", "fallo"]);
export type EstadoLote = z.infer<typeof EstadoLoteSchema>;

const entero = z.number().int().min(0);

export const LoteEtiquetasSchema = z.object({
  id: entero,
  desde: z.number().int().positive(),
  hasta: z.number().int().positive(),
  cantidad: z.number().int().positive(),
  /** pendiente = reservado, todavía sin resultado de impresión; fallo = no salió (se puede reimprimir). */
  estado: EstadoLoteSchema,
  impresora: z.string().nullable(),
  mensaje: z.string().nullable(),
  reimpresiones: entero,
  creadoPor: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
  actualizadoEn: z.iso.datetime({ offset: true }),
});
export type LoteEtiquetas = z.infer<typeof LoteEtiquetasSchema>;

/** GET /api/expedicion/etiquetas — próxima etiqueta, últimos lotes (hasta MAX_HISTORIAL etiquetas) y si puede imprimir. */
export const EtiquetasResponseSchema = z.object({
  proxima: z.number().int().positive(),
  lotes: z.array(LoteEtiquetasSchema),
  puedeImprimir: z.boolean(),
});
export type EtiquetasResponse = z.infer<typeof EtiquetasResponseSchema>;

/** POST /api/expedicion/etiquetas — reserva `cantidad` números y crea el lote `pendiente`. No imprime: imprime el navegador. */
export const ReservarEtiquetasBodySchema = z.object({
  cantidad: z
    .number({ error: "Ingresá cuántas etiquetas." })
    .int("Tiene que ser un número entero.")
    .min(1, "Al menos 1 etiqueta.")
    .max(MAX_ETIQUETAS_POR_LOTE, `Hasta ${MAX_ETIQUETAS_POR_LOTE} etiquetas por vez.`),
});
export type ReservarEtiquetasBody = z.infer<typeof ReservarEtiquetasBodySchema>;
export const LoteResponseSchema = z.object({ lote: LoteEtiquetasSchema });

/** POST /api/expedicion/etiquetas/[id]/resultado — cómo salió una impresión (o reimpresión) del lote. */
export const ResultadoLoteBodySchema = z.object({
  estado: z.enum(["impreso", "fallo"]),
  impresora: z.string().trim().max(120).nullable().optional(),
  mensaje: z.string().trim().max(1000).nullable().optional(),
});
export type ResultadoLoteBody = z.infer<typeof ResultadoLoteBodySchema>;

export const ErrorEtiquetasSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "ERROR"]),
  mensaje: z.string(),
});

export const ETIQUETAS_API = {
  base: "/api/expedicion/etiquetas",
  resultado: (id: number) => `/api/expedicion/etiquetas/${id}/resultado`,
};
export const etiquetasKeys = { todo: ["expedicion", "etiquetas"] as const };
