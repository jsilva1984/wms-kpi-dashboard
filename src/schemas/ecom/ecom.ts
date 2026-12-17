import { z } from "zod";

import { CanalEcomSchema } from "@/schemas/ingesta/ingesta";
import { SumasSchema } from "@/schemas/noecom/noecom";

/**
 * CONTRATO F5 — Status de Preparación Ecom (spec §7).
 *
 * Fuente: `pedidos_ecom` (1 fila = 1 pedido) con `canal_ooll` (MELI | INTRALOG) derivado en F3.
 * Agregación en SQL (funciones `ecom_*` security invoker → RLS por marca); cada ruta pasa solo
 * las marcas con el permiso del submódulo (`ctx.marcaIds`, respeta `?marca=`).
 *
 * Reglas (src/lib/reglas/ecom.ts, mismas en SQL; estado = upper(btrim(estado_pedido))):
 *  - Resumen: contables = todo salvo OD_DESPACHADO, OD_CARGA_CAMION, OD_RECIBIDO_DEV (las canceladas
 *    SÍ entran; el flag `cancelado` no excluye). Con "Demanda Total" (`incluirTodos`) no se excluye nada.
 *    Pick/Sep efectivos: OD_CANCELADA aporta 0. Canceladas por cliente: OD_CANCELADA → uni.
 *    Canceladas sin stock: OD_CARGA_CAMION con uni − uni_sep > 0 → uni − uni_sep.
 *    Pendientes y % cancelaciones se calculan en el cliente con `pendientesEcom` y `porcentajeCancelaciones`.
 *  - Por Fecha y Por Pedidos: contables = cancelado ≠ 'true' y estado ∉ {OD_CANCELADA, OD_DESPACHADO,
 *    OD_CARGA_CAMION, OD_RECIBIDO_DEV}; pick/sep crudos; pendientes = uni − pick/sep.
 *  - Fechas ISO; null = sin fecha (fuera de cualquier filtro de fechas).
 */

const fecha = z.iso.date();
const entero = z.number().int();

/** Totales del Resumen para una marca, un canal o el total. */
export const TotalesResumenEcomSchema = z.object({
  uni: entero,
  /** Pick efectivo (canceladas aportan 0). */
  pick: entero,
  /** Sep efectivo (canceladas aportan 0). */
  sep: entero,
  canceladasCliente: entero,
  canceladasSinStock: entero,
  pedidos: entero,
});
export type TotalesResumenEcom = z.infer<typeof TotalesResumenEcomSchema>;

/* ---------------- Resumen (§7.2) ---------------- */

export const FiltrosResumenEcomSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  incluirTodos: z.boolean().default(false),
});
export type FiltrosResumenEcom = z.infer<typeof FiltrosResumenEcomSchema>;

/** GET /api/ecom/resumen?desde&hasta&incluirTodos=1 */
export const ResumenEcomResponseSchema = z.object({
  /** Suma de `marcas`. */
  totales: TotalesResumenEcomSchema,
  /** Orden: uni desc. */
  marcas: z.array(TotalesResumenEcomSchema.extend({ marcaId: z.uuid() })),
  /** Fechas con datos de las marcas habilitadas (sin filtros), asc; null al final si hay filas sin fecha. */
  fechasDisponibles: z.array(fecha.nullable()),
});
export type ResumenEcomResponse = z.infer<typeof ResumenEcomResponseSchema>;

/** GET /api/ecom/resumen/canal?marca=<uuid>&... (mismos filtros) */
export const ResumenEcomCanalResponseSchema = z.object({
  marcaId: z.uuid(),
  /** Orden: uni desc. */
  canales: z.array(TotalesResumenEcomSchema.extend({ canal: CanalEcomSchema })),
});
export type ResumenEcomCanalResponse = z.infer<typeof ResumenEcomCanalResponseSchema>;

/* ---------------- Por Fecha (§7.3) ---------------- */

/** GET /api/ecom/por-fecha — contables agregadas por (fecha, marca, canal). El cliente filtra y consolida por (fecha, marca). */
export const FilaPorFechaEcomSchema = SumasSchema.extend({
  fecha: fecha.nullable(),
  marcaId: z.uuid(),
  canal: CanalEcomSchema,
});
export type FilaPorFechaEcom = z.infer<typeof FilaPorFechaEcomSchema>;

export const PorFechaEcomResponseSchema = z.object({ filas: z.array(FilaPorFechaEcomSchema) });
export type PorFechaEcomResponse = z.infer<typeof PorFechaEcomResponseSchema>;

/* ---------------- Por Pedidos (§7.4) ---------------- */

/** Una fila por pedido contable. */
export const FilaPorPedidoEcomSchema = SumasSchema.extend({
  pedido: z.string(),
  nombrePedido: z.string().nullable(),
  marcaId: z.uuid(),
  canal: CanalEcomSchema,
  /** "SIN SECTOR" si vacío. */
  sector: z.string(),
  fecha: fecha.nullable(),
});
export type FilaPorPedidoEcom = z.infer<typeof FilaPorPedidoEcomSchema>;

export const PorPedidosEcomResponseSchema = z.object({
  filas: z.array(FilaPorPedidoEcomSchema),
  /** `ecom.exportar` en alguna de las marcas consultadas. */
  puedeExportar: z.boolean(),
});
export type PorPedidosEcomResponse = z.infer<typeof PorPedidosEcomResponseSchema>;

/* ---------------- Pendientes (doc resto §12.6) ---------------- */

/** Etapa en la que está frenado un pedido Ecom no terminado. */
export const ETAPAS_ECOM = ["planificar", "pickear", "separar"] as const;
export const EtapaEcomSchema = z.enum(ETAPAS_ECOM);
export type EtapaEcom = z.infer<typeof EtapaEcomSchema>;

/**
 * Un pedido Ecom no cancelado frenado en una etapa:
 * OD_PENDIENTE → planificar · OD_PLANIFICADA / OD_PICKEADA_PARCIAL → pickear · OD_PICKEADA / OD_EN_SEPARACION → separar.
 */
export const FilaPendienteEcomSchema = z.object({
  pedido: z.string(),
  nombrePedido: z.string().nullable(),
  marcaId: z.uuid(),
  canal: CanalEcomSchema,
  /** "SIN SECTOR" si vacío. */
  sector: z.string(),
  /** "-" si vacío. */
  piso: z.string(),
  /** Campo "SD?" del WMS (1/true/si/sí/s = sí). */
  sameDay: z.boolean(),
  fecha: fecha.nullable(),
  /** Días corridos desde la creación hasta hoy (hora AR). null si no hay fecha. */
  dias: z.number().int().nullable(),
  etapa: EtapaEcomSchema,
  /** estado_pedido del WMS (OD_…). */
  estado: z.string(),
  uni: z.number().int(),
  plan: z.number().int(),
  pick: z.number().int(),
  sep: z.number().int(),
});
export type FilaPendienteEcom = z.infer<typeof FilaPendienteEcomSchema>;

/** GET /api/ecom/pendientes[?marca] — orden: fecha más vieja primero (sin fecha al final), pedido. */
export const PendientesEcomResponseSchema = z.object({
  filas: z.array(FilaPendienteEcomSchema),
  /** Hoy en hora AR (YYYY-MM-DD). */
  hoy: fecha,
  puedeExportar: z.boolean(),
});
export type PendientesEcomResponse = z.infer<typeof PendientesEcomResponseSchema>;

/* ---------------- Endpoints y keys ---------------- */
// Errores: mismo formato que No Ecom (`{ error, mensaje }`; 401/403 de conPermiso).

export const ECOM_API = {
  resumen: "/api/ecom/resumen",
  resumenCanal: "/api/ecom/resumen/canal",
  porFecha: "/api/ecom/por-fecha",
  porPedidos: "/api/ecom/por-pedidos",
} as const;

/** Prefijo ["datos","ecom"] = el que invalida la barra de ingesta. */
export const ecomKeys = {
  todo: ["datos", "ecom"] as const,
  resumen: (marca: string, f: FiltrosResumenEcom) => ["datos", "ecom", "resumen", marca, f] as const,
  resumenCanal: (marca: string, marcaId: string, f: FiltrosResumenEcom) =>
    ["datos", "ecom", "resumen-canal", marca, marcaId, f] as const,
  porFecha: (marca: string) => ["datos", "ecom", "por-fecha", marca] as const,
  porPedidos: (marca: string) => ["datos", "ecom", "por-pedidos", marca] as const,
};
