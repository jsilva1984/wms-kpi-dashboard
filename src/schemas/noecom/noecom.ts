import { z } from "zod";

import { TipoPedidoSchema } from "@/schemas/ingesta/ingesta";

/**
 * CONTRATO F4 — Status de Preparación No Ecom (spec §6).
 *
 * Fuente: tablas vigentes `grupo_pedidos` y `grupo_tienda_pedidos` con derivados F3
 * (tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente, tiendas_pedido).
 * Agregación en SQL (funciones `noecom_*` security invoker → RLS por marca) y
 * filtrado fino en el navegador donde el spec lo indica.
 *
 * Permisos: cada ruta usa `conPermiso(<submódulo>)` y pasa a SQL SOLO las marcas
 * con ese permiso (`ctx.marcaIds`, que respeta `?marca=`). Las marcas se devuelven
 * como `marcaId`; nombre y color salen de la sesión del cliente.
 *
 * Reglas (src/lib/reglas/noecom.ts, mismas en SQL):
 *  - Contable = grupo no excluido (VIDRIERA, MATERIALES EMPAQUE, PACKAGING, PROMOCION; vacío cuenta)
 *    y estado ≠ OD_TERMINADO (salvo "Demanda Total" = incluirTerminados).
 *  - Métricas siempre recalculadas desde sumas; `pedidos` = pedidos distintos.
 *  - Fechas ISO 'YYYY-MM-DD'; null = sin fecha (la UI muestra "SIN FECHA").
 */

const fecha = z.iso.date();
const entero = z.number().int();

/** Sumas base; pendientes y eficiencias se derivan con `metricas()` en el cliente. */
export const SumasSchema = z.object({
  uni: entero,
  pick: entero,
  sep: entero,
});
export type Sumas = z.infer<typeof SumasSchema>;

/* ---------------- Resumen (§6.1) ---------------- */

/** Query de GET /api/noecom/resumen y /api/noecom/resumen/canal. */
export const FiltrosResumenSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  tipoPedido: TipoPedidoSchema.optional(),
  /** Canales (nivel pedido). Vacío = todos. En la query: `canal` repetible. */
  canales: z.array(z.string().min(1)).max(100).default([]),
  incluirTerminados: z.boolean().default(false),
});
export type FiltrosResumen = z.infer<typeof FiltrosResumenSchema>;

export const FilaMarcaResumenSchema = SumasSchema.extend({
  marcaId: z.uuid(),
  pedidos: entero,
});
export type FilaMarcaResumen = z.infer<typeof FilaMarcaResumenSchema>;

/** GET /api/noecom/resumen */
export const ResumenResponseSchema = z.object({
  /** Totales = suma de `marcas` (un pedido pertenece a una sola marca). */
  totales: SumasSchema.extend({ pedidos: entero }),
  /** Orden: uni desc. */
  marcas: z.array(FilaMarcaResumenSchema),
  /** Fechas con datos (sin filtros, solo marcas habilitadas), asc. null = hay filas sin fecha. */
  fechasDisponibles: z.array(fecha.nullable()),
  /** Canales distintos (sin filtros, solo marcas habilitadas), alfabéticos. */
  canalesDisponibles: z.array(z.string()),
});
export type ResumenResponse = z.infer<typeof ResumenResponseSchema>;

/** GET /api/noecom/resumen/canal?marca=<uuid>&... (mismos filtros que el resumen) */
export const ResumenCanalResponseSchema = z.object({
  marcaId: z.uuid(),
  /** Orden: uni desc. Si se filtró por canales, solo esos. */
  canales: z.array(SumasSchema.extend({ canal: z.string(), pedidos: entero })),
});
export type ResumenCanalResponse = z.infer<typeof ResumenCanalResponseSchema>;

/** GET /api/noecom/semanal — demanda total (incluye terminados, excluye los 4 grupos), sin filtros. */
export const DemandaSemanalResponseSchema = z.object({
  /** Por fecha y marca (el cliente agrupa en semanas domingo–sábado con `semanasConDatosDe`). Sin filas sin fecha. */
  filas: z.array(z.object({ fecha, marcaId: z.uuid(), uni: entero })),
});
export type DemandaSemanalResponse = z.infer<typeof DemandaSemanalResponseSchema>;

/* ---------------- Por Fecha (§6.2) ---------------- */

/** GET /api/noecom/por-fecha — contables sin terminados, agregadas. El cliente filtra y consolida por (fecha, marca). */
export const FilaPorFechaSchema = SumasSchema.extend({
  fecha: fecha.nullable(),
  marcaId: z.uuid(),
  canal: z.string(),
  /** Grupo de mercadería; "SIN GRUPO" si vacío. */
  grupo: z.string(),
  tipoPedido: TipoPedidoSchema,
});
export type FilaPorFecha = z.infer<typeof FilaPorFechaSchema>;

export const PorFechaResponseSchema = z.object({ filas: z.array(FilaPorFechaSchema) });
export type PorFechaResponse = z.infer<typeof PorFechaResponseSchema>;

/* ---------------- Por Pedidos (§6.3) ---------------- */

/** Una fila por (pedido, grupo de mercadería), contables sin terminados. */
export const FilaPorPedidoSchema = SumasSchema.extend({
  pedido: z.string(),
  grupo: z.string(),
  nombrePedido: z.string().nullable(),
  codigoTienda: z.string(),
  cliente: z.string(),
  /** null = sin grupo determinado ("Clientes"). */
  grupoCliente: z.string().nullable(),
  tipoPedido: TipoPedidoSchema,
  marcaId: z.uuid(),
  canal: z.string(),
  fecha: fecha.nullable(),
});
export type FilaPorPedido = z.infer<typeof FilaPorPedidoSchema>;

export const PorPedidosResponseSchema = z.object({
  filas: z.array(FilaPorPedidoSchema),
  /** El usuario tiene `noecom.exportar` en alguna de las marcas consultadas. */
  puedeExportar: z.boolean(),
});
export type PorPedidosResponse = z.infer<typeof PorPedidosResponseSchema>;

/* ---------------- Pendientes de planificar (doc resto §12.1) ---------------- */

/**
 * Una línea (pedido, grupo) que espera plan: estado OD_PENDIENTE y uni − plan > 0.
 * Las líneas ya planificadas con saldo (faltante del WMS) no cuentan.
 */
export const FilaPendienteNoEcomSchema = z.object({
  pedido: z.string(),
  /** "SIN GRUPO" si vacío. */
  grupo: z.string(),
  nombrePedido: z.string().nullable(),
  codigoTienda: z.string(),
  cliente: z.string(),
  /** null = sin grupo de clientes determinado. */
  grupoCliente: z.string().nullable(),
  canal: z.string(),
  tipoPedido: TipoPedidoSchema,
  marcaId: z.uuid(),
  /** null = sin fecha (la UI muestra "SIN FECHA"). */
  fecha: fecha.nullable(),
  /** Días corridos desde la creación hasta hoy (hora AR, calculado en el servidor). null si no hay fecha. */
  dias: entero.nullable(),
  uni: entero,
  plan: entero,
  /** uni − plan (> 0). */
  pend: entero,
});
export type FilaPendienteNoEcom = z.infer<typeof FilaPendienteNoEcomSchema>;

/** GET /api/noecom/pendientes[?marca][&mercaderia] — orden: fecha más vieja primero (sin fecha al final), pedido, grupo. */
export const PendientesNoEcomResponseSchema = z.object({
  filas: z.array(FilaPendienteNoEcomSchema),
  /** Hoy en hora AR (YYYY-MM-DD), para que la UI no lea el reloj en el render. */
  hoy: fecha,
  puedeExportar: z.boolean(),
  /** Pedidos en revisión (total, todas las marcas): no figuran en `filas`. 0 si la RLS no deja leerlos. */
  enRevision: z.number().int().min(0).default(0),
});
export type PendientesNoEcomResponse = z.infer<typeof PendientesNoEcomResponseSchema>;

/** GET /api/noecom/por-pedidos/grupos?pedido=<n> — todas las líneas del pedido, SIN exclusiones. */
export const PedidoGruposResponseSchema = z.object({
  pedido: z.string(),
  marcaId: z.uuid(),
  lineas: z.array(
    SumasSchema.extend({
      grupo: z.string(),
      nombrePedido: z.string().nullable(),
      estadoPedido: z.string().nullable(),
    }),
  ),
});
export type PedidoGruposResponse = z.infer<typeof PedidoGruposResponseSchema>;

/* ---------------- Por Clientes (§6.4) ---------------- */

/** Una fila por (pedido, tienda, grupo de mercadería) de grupo_tienda_pedidos, contables sin terminados, con tienda. */
export const FilaPorClienteSchema = SumasSchema.extend({
  pedido: z.string(),
  nombrePedido: z.string().nullable(),
  tienda: z.string(),
  cliente: z.string(),
  canal: z.string(),
  /** Resuelto POR TIENDA; null = sin grupo. */
  grupoCliente: z.string().nullable(),
  grupo: z.string(),
  tipoPedido: TipoPedidoSchema,
  marcaId: z.uuid(),
  fecha: fecha.nullable(),
  /** Tiendas distintas del pedido (> 1 = repartido). */
  tiendasPedido: entero,
});
export type FilaPorCliente = z.infer<typeof FilaPorClienteSchema>;

export const PorClientesResponseSchema = z.object({ filas: z.array(FilaPorClienteSchema) });
export type PorClientesResponse = z.infer<typeof PorClientesResponseSchema>;

/* ---------------- Mercadería: Producto / Insumos ---------------- */
// Insumos = grupos de mercadería VIDRIERA, MATERIALES EMPAQUE, PACKAGING y PROMOCION
// (`GRUPOS_EXCLUIDOS` de src/lib/reglas/noecom.ts). Producto = todo lo demás (comportamiento
// histórico). Query param `?mercaderia=insumos` en resumen, resumen/canal, semanal, por-fecha,
// por-pedidos y por-clientes; ausente = "producto". Valor inválido → 400 DATOS_INVALIDOS.
// SQL: parámetro `p_mercaderia text default 'producto'` (migración 20261210154826_noecom_insumos).

export const MERCADERIAS = ["producto", "insumos"] as const;
export const MercaderiaSchema = z.enum(MERCADERIAS);
export type Mercaderia = z.infer<typeof MercaderiaSchema>;
export const MERCADERIA_DEFAULT: Mercaderia = "producto";
export const PARAM_MERCADERIA = "mercaderia";
export const ETIQUETA_MERCADERIA: Record<Mercaderia, string> = {
  producto: "Producto",
  insumos: "Insumos",
};

/* ---------------- Endpoints y keys ---------------- */
// Errores: `AuthErrorSchema` (401/403) de src/schemas/auth/permisos.ts; 500 → { error: "ERROR_INTERNO", mensaje }.
// Todas aceptan `?marca=<uuid>` (lo valida conPermiso). `marca` = valor del selector de marca o "todas".

export const NOECOM_API = {
  resumen: "/api/noecom/resumen",
  resumenCanal: "/api/noecom/resumen/canal",
  semanal: "/api/noecom/semanal",
  porFecha: "/api/noecom/por-fecha",
  porPedidos: "/api/noecom/por-pedidos",
  pedidoGrupos: "/api/noecom/por-pedidos/grupos",
  porClientes: "/api/noecom/por-clientes",
} as const;

/** Prefijo ["datos","noecom"] = el que invalida la barra de ingesta y Maestros. */
export const noecomKeys = {
  todo: ["datos", "noecom"] as const,
  resumen: (marca: string, m: Mercaderia, f: FiltrosResumen) =>
    ["datos", "noecom", "resumen", marca, m, f] as const,
  resumenCanal: (marca: string, m: Mercaderia, marcaId: string, f: FiltrosResumen) =>
    ["datos", "noecom", "resumen-canal", marca, m, marcaId, f] as const,
  semanal: (marca: string, m: Mercaderia) => ["datos", "noecom", "semanal", marca, m] as const,
  porFecha: (marca: string, m: Mercaderia) => ["datos", "noecom", "por-fecha", marca, m] as const,
  porPedidos: (marca: string, m: Mercaderia) => ["datos", "noecom", "por-pedidos", marca, m] as const,
  pedidoGrupos: (pedido: string) => ["datos", "noecom", "pedido-grupos", pedido] as const,
  porClientes: (marca: string, m: Mercaderia) => ["datos", "noecom", "por-clientes", marca, m] as const,
};
