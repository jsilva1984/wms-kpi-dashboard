import { z } from "zod";

import { MercaderiaSchema } from "@/schemas/noecom/noecom";

/**
 * CONTRATO — Ciclo del pedido (módulo "ciclo"): de que el pedido entra a preparación hasta que sale en una guía.
 *
 * Unidad = pedido × tienda (`tracking` = REP|B2B-<seller>-<sucursalId>-<pedido>). Alcance: No Ecom (REP y B2B).
 *
 * Fuentes WMS (solo lectura, verificadas en vivo el 2026-12-22/23):
 *   pedido/find_resumen_tienda_by                 unidades y estado por pedido × tienda
 *   pedido/find_resumen_grupo_tienda_by           grupo de artículo: separa producto de insumos
 *   pedido/{pedidoId}/estados                     quién y cuándo: ingreso, planificación, pickeo, separación
 *   picking/planes_picking/find_by                olas (toma `fecha_hh` como "desde"; futura = vacío)
 *   pallet/find_pre_despacho                      cajas DP con remito que todavía no están en una guía
 *   despacho/find_by_cab + despacho/{id}/find_by_det   guías y sus cajas
 *   pallet/{numero}/contenido_by_numero_as_dto    qué pedido va en cada caja (no cambia: se lee una sola vez)
 *
 * Despachar NO cambia el estado del pedido en el WMS: "Despachado" sale de la guía. El WMS solo guarda la
 * creación de la guía; "carga de camión" y "COT OK" llevan la hora en que el tablero las vio por primera vez.
 *
 * La lectura es incremental y tiene un tope de tiempo: lo que no entra queda pendiente (`cajasPendientes` /
 * `pedidosPendientes`) y se completa en la próxima actualización.
 */

/* ---------------- Etapas ---------------- */

export const ETAPAS_CICLO = [
  "ingresado",
  "planificado",
  "en_picking",
  "separado",
  "pre_despacho",
  "despachado",
  /** Terminado a mano en el WMS (OD_TERMINADO) sin ninguna caja en guía ni en Pre despacho. */
  "cerrado_sin_guia",
] as const;
export const EtapaCicloSchema = z.enum(ETAPAS_CICLO);
export type EtapaCiclo = z.infer<typeof EtapaCicloSchema>;

export const TIPOS_CICLO = ["REP", "B2B"] as const;
export const TipoCicloSchema = z.enum(TIPOS_CICLO);
export type TipoCiclo = z.infer<typeof TipoCicloSchema>;

/** Días hábiles para despachar un pedido cuyo grupo no tiene día de despacho (Clientes, Internos). */
export const DIAS_HABILES_SIN_DIA = 3;
/** Días de ingreso que lee "Actualizar"; los pedidos abiertos más viejos se siguen hasta DIAS_MAX_SEGUIMIENTO. */
export const DIAS_LECTURA = 10;
export const DIAS_MAX_SEGUIMIENTO = 45;
/** Período de la pantalla (fecha de ingreso). */
export const DIAS_PERIODO = [3, 7, 14, 30] as const;
export const DiasPeriodoSchema = z.coerce.number().pipe(z.union([z.literal(3), z.literal(7), z.literal(14), z.literal(30)]));
export type DiasPeriodo = z.infer<typeof DiasPeriodoSchema>;
export const DIAS_PERIODO_DEFECTO: DiasPeriodo = 7;

/* ---------------- Lista: GET /api/ciclo?dias=7[&marca=] ---------------- */

const instante = z.iso.datetime({ offset: true });
const entero = z.number().int();

/** Hechos de un pedido × tienda tal como salen de la base (sin etapa). */
export const HechosCicloSchema = z.object({
  tracking: z.string().min(1),
  pedido: z.string(),
  nombre: z.string().nullable(),
  tipo: TipoCicloSchema,
  marca: z.string(),
  tienda: z.string(),
  cliente: z.string(),
  grupoCliente: z.string().nullable(),
  /** Insumos = más de la mitad de las unidades son de vidriera, empaque, packaging o promoción. null = todavía no se leyó. */
  mercaderia: MercaderiaSchema.nullable(),
  /** Estado del pedido en el WMS (OD_PENDIENTE, OD_PICKEADA…). */
  estadoWms: z.string(),
  unidades: entero,
  planificadas: entero,
  pickeadas: entero,
  separadas: entero,
  /** Unidades de líneas de ola sin finalizar (todavía se pueden pickear). */
  pendientesOla: entero,
  /** Unidades en cajas con remito y sin guía. */
  enPreDespacho: entero,
  /** Unidades en cajas que ya están en una guía. */
  enGuia: entero,
  ingresoEn: instante,
  planificadoEn: instante.nullable(),
  primerPickEn: instante.nullable(),
  /** Último movimiento de separación registrado. */
  ultimaSeparacionEn: instante.nullable(),
  /** Creación de la última guía que lleva cajas del pedido. */
  despachadoEn: instante.nullable(),
  /** Estado de esa guía (DP_INICIADO, DP_CARGA_CAMION, DP_COT_OK). */
  estadoGuia: z.string().nullable(),
  guias: z.array(entero),
  olas: z.array(z.string()),
  cajas: z.array(z.string()),
});
export type HechosCiclo = z.infer<typeof HechosCicloSchema>;

export const PedidoCicloSchema = HechosCicloSchema.extend({
  etapa: EtapaCicloSchema,
  /** Ya salió una parte en una guía, pero todavía queda algo por despachar. */
  parcial: z.boolean(),
  /** Horas de días hábiles (24 por día) desde el ingreso hasta el despacho, o hasta ahora si sigue abierto; null si está cerrado sin guía. */
  horas: z.number().nonnegative().nullable(),
  /** Día en que tenía que salir según su grupo de clientes. */
  previsto: z.iso.date(),
  /** Días hábiles después de `previsto` hasta el despacho, o hasta hoy si sigue abierto; null si está cerrado sin guía. */
  diasDemora: entero.nonnegative().nullable(),
  /** Sigue sin despachar y ya pasó su día. */
  demorado: z.boolean(),
});
export type PedidoCiclo = z.infer<typeof PedidoCicloSchema>;

export const CicloResponseSchema = z.object({
  dias: entero,
  actualizadoEn: instante.nullable(),
  /** Cajas de guías / Pre despacho cuyo contenido falta leer (se completa al volver a actualizar). */
  cajasPendientes: entero.nonnegative(),
  /** Pedidos cuyo historial de estados falta leer. */
  pedidosPendientes: entero.nonnegative(),
  /** Feriados cargados en Maestros (YYYY-MM-DD). */
  feriados: z.array(z.iso.date()),
  pedidos: z.array(PedidoCicloSchema),
});
export type CicloResponse = z.infer<typeof CicloResponseSchema>;

/* ---------------- Detalle: GET /api/ciclo/detalle?tracking= ---------------- */

export const DetalleCicloSchema = z.object({
  tracking: z.string(),
  ingreso: z.object({ en: instante, por: z.string().nullable() }),
  planificado: z.object({ en: instante, por: z.string().nullable() }).nullable(),
  primerPick: z.object({ en: instante, por: z.string().nullable() }).nullable(),
  ultimaSeparacion: z.object({ en: instante, por: z.string().nullable() }).nullable(),
  terminado: z.object({ en: instante, por: z.string().nullable() }).nullable(),
  olas: z.array(
    z.object({ nombre: z.string(), por: z.string().nullable(), requeridas: entero, pickeadas: entero, pendientes: entero }),
  ),
  /** Cajas con remito sin guía. */
  preDespacho: z.array(z.object({ caja: z.string(), remito: z.string().nullable(), creadaEn: instante.nullable(), unidades: entero })),
  guias: z.array(
    z.object({
      numero: entero,
      tipo: z.string(),
      estado: z.string(),
      creadaEn: instante,
      por: z.string().nullable(),
      transporte: z.string().nullable(),
      /** Primera vez que el tablero vio la guía en ese estado (el WMS no guarda la hora). */
      cargaCamionVistaEn: instante.nullable(),
      cotOkVistaEn: instante.nullable(),
      cajas: z.array(z.object({ caja: z.string(), remito: z.string().nullable(), unidades: entero })),
    }),
  ),
});
export type DetalleCiclo = z.infer<typeof DetalleCicloSchema>;

export const TrackingCicloSchema = z.string().regex(/^(REP|B2B)-\d+-\d+-[A-Za-z0-9]+$/);

/* ---------------- Endpoints y query keys ---------------- */

export const CICLO_API = {
  actualizar: "/api/ingesta/ciclo",
  lista: "/api/ciclo",
  detalle: "/api/ciclo/detalle",
} as const;

/** Cuelgan de ["datos", "ciclo", …]: los invalida "Actualizar". */
export const cicloKeys = {
  lista: (dias: number, marca: string) => ["datos", "ciclo", "lista", dias, marca] as const,
  detalle: (tracking: string) => ["datos", "ciclo", "detalle", tracking] as const,
};
