import { z } from "zod";

import { FilaCargaInicialSchema } from "@/schemas/carga-inicial/carga-inicial";
import { FilaDespachoClienteSchema, FilaDespachoPropioSchema } from "@/schemas/despacho/despacho";
import { FilaProductividadCdSchema } from "@/schemas/productividad/base";
import { FilaProductividadSchema } from "@/schemas/produccion/produccion";

/**
 * CONTRATO F2 — Ingesta a demanda desde el WMS (Status Prep No Ecom y Ecom).
 *
 * Flujo (un POST, una ejecución):
 *   1. RPC `ingesta_iniciar(modulo)`     → id de ejecución (bloqueo por módulo, mínimo 2 min entre lecturas).
 *   2. Login al WMS y lectura paginada completa (aborta si llegan menos filas que `totalElements`).
 *   3. RPC `ingesta_cargar_lote(id, tabla, filas)` en lotes de 2.000 → tablas staging.
 *   4. RPC `ingesta_confirmar(id, esperadas)` → swap atómico staging → tabla vigente,
 *      resolviendo `marca_id` por `marcas.nombre_wms` (desconocidos → "SIN SELLER").
 *   Ante cualquier error: RPC `ingesta_fallar(id, mensaje)`; la tabla vigente no se toca.
 *
 * Fuentes: supabase/migrations/*_ingesta.sql, src/lib/wms/*, src/lib/ingesta/*,
 * src/app/api/ingesta/{noecom,ecom}/*, src/hooks/queries/useIngesta.ts.
 */

/* ---------------- Módulos y tablas ---------------- */

export const MODULOS_INGESTA = ["noecom", "ecom", "produccion", "productividad", "despacho", "carga_inicial", "remanentes", "ciclo"] as const;
export const ModuloIngestaSchema = z.enum(MODULOS_INGESTA);
export type ModuloIngesta = z.infer<typeof ModuloIngestaSchema>;

export const TABLAS_INGESTA = [
  "grupo_pedidos",
  "tiendas_destino",
  "grupo_tienda_pedidos",
  "pedidos_ecom",
  "productividad",
  "productividad_cd",
  "despacho_clientes",
  "despacho_propios",
  "carga_inicial",
  "remanentes",
] as const;
export const TablaIngestaSchema = z.enum(TABLAS_INGESTA);
export type TablaIngesta = z.infer<typeof TablaIngestaSchema>;

/** Tablas que reemplaza cada módulo (todas juntas, en una sola transacción). */
export const TABLAS_DE_MODULO = {
  noecom: ["grupo_pedidos", "tiendas_destino", "grupo_tienda_pedidos"],
  ecom: ["pedidos_ecom"],
  /** F6: ingesta propia por rango de fechas (src/lib/produccion/ingesta.ts). */
  produccion: ["productividad"],
  /** Productividad del CD: días pendientes por tramos o Excel histórico (src/lib/productividad/). */
  productividad: ["productividad_cd"],
  /** Pendiente de Despacho: foto completa de las dos tablas (src/lib/despacho/). */
  despacho: ["despacho_clientes", "despacho_propios"],
  /** Status Carga Inicial: reemplazo por pedido (src/lib/carga-inicial/). */
  carga_inicial: ["carga_inicial"],
  /** Status Remanentes: reemplazo por pedido (src/lib/remanentes/). */
  remanentes: ["remanentes"],
  /** Ciclo del pedido: guardado incremental propio, sin staging (src/lib/ciclo/). */
  ciclo: [],
} as const satisfies Record<ModuloIngesta, readonly TablaIngesta[]>;

/**
 * Rangos que ofrece "Actualizar desde WMS" (Última semana / Últimos 14 días / Último mes).
 * noecom/ecom: 30 = lectura de 30 días y reemplazo total del módulo; 7 y 14 = lectura desde
 * hoy AR − (N − 1) y reemplazo SOLO de los pedidos con fecha_creacion >= ese día (o sin fecha).
 * produccion: rango hoy AR − (N − 1) .. hoy, leído en tramos de DIAS_MAX_POR_IMPORTACION.
 */
export const DIAS_ACTUALIZACION = [7, 14, 30] as const;
export const DiasActualizacionSchema = z.union([z.literal(7), z.literal(14), z.literal(30)]);
export type DiasActualizacion = z.infer<typeof DiasActualizacionSchema>;

/** Body opcional de POST /api/ingesta/{noecom|ecom}. Sin body = 30 días (comportamiento anterior). */
export const ActualizarIngestaBodySchema = z.object({ dias: DiasActualizacionSchema });
export type ActualizarIngestaBody = z.infer<typeof ActualizarIngestaBodySchema>;

/** Días hacia atrás que lee cada actualización (fecha_creacion_dd = hoy AR − N). */
export const DIAS_INGESTA = 30;
/**
 * Filas por llamada a `ingesta_cargar_lote` (la RPC acepta hasta 5.000). Con 2.000 los lotes
 * llegaban a ~7,9 s contra el statement_timeout de 8 s del rol authenticated.
 */
export const FILAS_POR_LOTE = 1000;
/** Mínimo entre dos ejecuciones OK del mismo módulo. */
export const MINUTOS_ENTRE_LECTURAS = 2;
/**
 * Una ejecución 'en_curso' con más de estos minutos se considera vencida (las rutas cortan a los
 * 5 min). Mismo valor que usan `ingesta_iniciar*` en SQL para pasarla a 'error' al reintentar.
 */
export const MINUTOS_VENCIMIENTO = 10;

/* ---------------- Filas (snake_case = columnas de staging y de la tabla vigente) ---------------- */
// `seller` es la razon_social cruda del WMS; la marca se resuelve en SQL al confirmar.
// Fechas: 'YYYY-MM-DD' (columna date). Unidades: enteros, null del WMS → 0.

const texto = z.string().nullable();
/** Entero (el mapper redondea); se admite negativo para no abortar por un ajuste del WMS. */
const unidades = z.number().int();
const fecha = z.iso.date().nullable();

const CantidadesYEstado = {
  sector: texto,
  uni: unidades,
  uni_plan: unidades,
  uni_pick: unidades,
  uni_sep: unidades,
  uni_pend: unidades,
  seller: texto,
  estado_pedido: texto,
  fecha_creacion: fecha,
  ooll_asignado: texto,
};

/** pedido/find_resumen_grupo_by → grupo_pedidos (1 fila = pedido + grupo de mercadería). */
export const FilaGrupoPedidoSchema = z.object({
  tipo: texto,
  pedido: z.string().min(1),
  nombre_pedido: texto,
  grupo: texto,
  ...CantidadesYEstado,
  es_retira: texto,
});
export type FilaGrupoPedido = z.infer<typeof FilaGrupoPedidoSchema>;

/** pedido/find_resumen_tienda_by → tiendas_destino (1 fila = pedido + tienda). */
export const FilaTiendaDestinoSchema = z.object({
  tipo: texto,
  tracking_pedido: texto,
  pedido: z.string().min(1),
  nombre_pedido: texto,
  tiendas_destino: texto,
  ...CantidadesYEstado,
});
export type FilaTiendaDestino = z.infer<typeof FilaTiendaDestinoSchema>;

/** pedido/find_resumen_grupo_tienda_by → grupo_tienda_pedidos (pedido + grupo + tienda). */
export const FilaGrupoTiendaSchema = FilaGrupoPedidoSchema.extend({ tienda: texto });
export type FilaGrupoTienda = z.infer<typeof FilaGrupoTiendaSchema>;

/** pedido/find_by (tipo_orden=ECOM) → pedidos_ecom (1 fila = pedido). */
export const FilaPedidoEcomSchema = z.object({
  tipo: texto,
  canal: texto,
  tracking_pedido: texto,
  pedido: z.string().min(1),
  nombre_pedido: texto,
  piso: texto,
  sector: texto,
  sectores: texto,
  uni: unidades,
  uni_plan: unidades,
  uni_pick: unidades,
  uni_sep: unidades,
  uni_pend: unidades,
  uni_nc: unidades,
  seller: texto,
  estado_pedido: texto,
  /** 'true' / 'false' como texto, tal cual el WMS. */
  cancelado: texto,
  sd: texto,
  tienda_destino: texto,
  fecha_creacion: fecha,
  tracking_paquete: texto,
  estado_paquete: texto,
  ooll_asignado: texto,
  patente_dist: texto,
  sucursal: texto,
});
export type FilaPedidoEcom = z.infer<typeof FilaPedidoEcomSchema>;

export const FILA_SCHEMA_DE_TABLA = {
  grupo_pedidos: FilaGrupoPedidoSchema,
  tiendas_destino: FilaTiendaDestinoSchema,
  grupo_tienda_pedidos: FilaGrupoTiendaSchema,
  pedidos_ecom: FilaPedidoEcomSchema,
  productividad: FilaProductividadSchema,
  productividad_cd: FilaProductividadCdSchema,
  despacho_clientes: FilaDespachoClienteSchema,
  despacho_propios: FilaDespachoPropioSchema,
  carga_inicial: FilaCargaInicialSchema,
  remanentes: FilaCargaInicialSchema,
} as const satisfies Record<TablaIngesta, z.ZodType>;

/* ---------------- Derivados (F3): columnas calculadas en TS al ingerir / recalcular ---------------- */
// Reglas en src/lib/reglas/* (spec §5 y §7.1). Se guardan como columnas para que
// las pantallas lean agregados sin recalcular miles de filas en cada GET.

export const TipoPedidoSchema = z.enum(["REMA", "STD"]);
export type TipoPedido = z.infer<typeof TipoPedidoSchema>;

export const CanalEcomSchema = z.enum(["MELI", "INTRALOG"]);
export type CanalEcom = z.infer<typeof CanalEcomSchema>;

/** Derivados a nivel pedido (grupo_pedidos): tienda/cliente/canal por §5.4, grupo de clientes por §5.5. */
export const DerivadosPedidoSchema = z.object({
  tipo_pedido: TipoPedidoSchema,
  /** Primera tienda del pedido que existe en `clientes`; si ninguna, la primera; si no hay, "SIN TIENDA". */
  codigo_tienda: z.string().min(1),
  /** "SIN CLIENTE" si la tienda no está en `clientes`. */
  cliente: z.string().min(1),
  /** "SIN CANAL" si la tienda no está en `clientes` o no tiene canal. */
  canal: z.string().min(1),
  /** null = sin grupo determinado (la UI lo muestra como "Clientes"). */
  grupo_cliente: z.string().nullable(),
});
export type DerivadosPedido = z.infer<typeof DerivadosPedidoSchema>;

/** Derivados por (pedido, tienda) en grupo_tienda_pedidos: la resolución de grupo es POR TIENDA (§6.4). */
export const DerivadosGrupoTiendaSchema = z.object({
  tipo_pedido: TipoPedidoSchema,
  cliente: z.string().min(1),
  canal: z.string().min(1),
  grupo_cliente: z.string().nullable(),
  /** Tiendas distintas del pedido (> 1 = pedido repartido entre grupos). */
  tiendas_pedido: z.number().int().nonnegative(),
});
export type DerivadosGrupoTienda = z.infer<typeof DerivadosGrupoTiendaSchema>;

export const DerivadosEcomSchema = z.object({ canal_ooll: CanalEcomSchema });
export type DerivadosEcom = z.infer<typeof DerivadosEcomSchema>;

/** Lo que efectivamente se manda a `ingesta_cargar_lote`: fila cruda + derivados. */
export const FILA_CARGA_SCHEMA_DE_TABLA = {
  grupo_pedidos: FilaGrupoPedidoSchema.extend(DerivadosPedidoSchema.shape),
  tiendas_destino: FilaTiendaDestinoSchema,
  grupo_tienda_pedidos: FilaGrupoTiendaSchema.extend(DerivadosGrupoTiendaSchema.shape),
  pedidos_ecom: FilaPedidoEcomSchema.extend(DerivadosEcomSchema.shape),
  productividad: FilaProductividadSchema,
  productividad_cd: FilaProductividadCdSchema,
  despacho_clientes: FilaDespachoClienteSchema,
  despacho_propios: FilaDespachoPropioSchema,
  carga_inicial: FilaCargaInicialSchema,
  remanentes: FilaCargaInicialSchema,
} as const satisfies Record<TablaIngesta, z.ZodType>;

/* ---------------- Ejecuciones ---------------- */

export const EstadoEjecucionSchema = z.enum(["en_curso", "ok", "error"]);
export type EstadoEjecucion = z.infer<typeof EstadoEjecucionSchema>;

/** Fila de `ingesta_ejecuciones` (camelCase). */
export const EjecucionSchema = z.object({
  id: z.uuid(),
  modulo: ModuloIngestaSchema,
  estado: EstadoEjecucionSchema,
  /** Texto de avance mientras está en curso ("Leyendo pedidos por grupo…"). */
  paso: z.string().nullable(),
  iniciadaEn: z.iso.datetime({ offset: true }),
  finalizadaEn: z.iso.datetime({ offset: true }).nullable(),
  iniciadoPorEmail: z.string().nullable(),
  /** Filas confirmadas por tabla (vacío hasta terminar OK). */
  filas: z.record(z.string(), z.number().int().nonnegative()),
  /** razon_social sin marca dada de alta (sus filas quedan en "SIN SELLER"). */
  sellersDesconocidos: z.array(z.string()),
  error: z.string().nullable(),
});
export type Ejecucion = z.infer<typeof EjecucionSchema>;

/** GET /api/ingesta/{modulo}/estado */
export const EstadoIngestaResponseSchema = z.object({
  modulo: ModuloIngestaSchema,
  /** Última ejecución OK: define "Actualizado hace X min". */
  ultimaOk: EjecucionSchema.nullable(),
  /** Ejecución en curso, si hay (de cualquier usuario). */
  enCurso: EjecucionSchema.nullable(),
  /** Última ejecución con error posterior a la última OK, si hay. */
  ultimoError: EjecucionSchema.nullable(),
  /** El usuario tiene `{modulo}.actualizar` en alguna marca (o es admin). */
  puedeActualizar: z.boolean(),
});
export type EstadoIngestaResponse = z.infer<typeof EstadoIngestaResponseSchema>;

/* ---------------- Errores ---------------- */

export const IngestaErrorSchema = z.object({
  error: z.enum([
    "NO_AUTENTICADO",
    "SIN_PERMISO",
    /** Ya hay una lectura de este módulo en curso. */
    "EN_CURSO",
    /** Pasaron menos de MINUTOS_ENTRE_LECTURAS desde la última OK. */
    "MUY_PRONTO",
    /** Faltan WMS_BASE_URL / WMS_USER / WMS_PASSWORD. */
    "FALTA_CONFIG_WMS",
    /** Login rechazado o sesión del WMS inválida. */
    "WMS_LOGIN",
    /** El WMS respondió con error, timeout, formato inesperado o lectura incompleta. */
    "WMS_ERROR",
    /** El WMS devolvió 0 filas: no se reemplaza nada. */
    "SIN_DATOS",
    /**
     * Productividad del CD (409): algún día del tramo ya está cargado y no se vuelve a leer
     * del WMS. `mensaje` = texto de la RPC con las fechas ("Estos días ya están cargados…").
     */
    "YA_CARGADO",
    "ERROR_INTERNO",
  ]),
  mensaje: z.string(),
  /** EN_CURSO / errores durante la ejecución: id de la ejecución. */
  ejecucionId: z.uuid().optional(),
  /** MUY_PRONTO: segundos hasta poder reintentar. */
  reintentarEnSeg: z.number().int().nonnegative().optional(),
});
export type IngestaError = z.infer<typeof IngestaErrorSchema>;

/* ---------------- Endpoints y query keys ---------------- */

export const INGESTA_API = {
  /** POST: ejecuta la lectura completa y responde la `Ejecucion` final (200) o `IngestaError`. */
  actualizar: (m: ModuloIngesta) => `/api/ingesta/${m}`,
  /** GET: `EstadoIngestaResponse`. */
  estado: (m: ModuloIngesta) => `/api/ingesta/${m}/estado`,
} as const;

export const ingestaKeys = {
  estado: (m: ModuloIngesta) => ["ingesta", m, "estado"] as const,
};
