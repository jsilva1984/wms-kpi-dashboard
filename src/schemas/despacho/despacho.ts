import { z } from "zod";

/**
 * CONTRATO — Pendiente de Despacho (módulo "despacho").
 *
 * Réplica de Panel Logístico › Pendiente de Despacho (Clientes y Propios), leyendo el WMS
 * por endpoint (sin Agente Local). Cajas/contenedores ya armados que todavía no tienen remito.
 *
 * Fuentes WMS (verificadas en vivo el 2026-12-14, todas de solo lectura):
 *   Clientes  GET  pallet/find_bandeja_comercial?fecha=YYYY-MM-DD        (array JSON, ~2 s)
 *   Propios   GET  pallet/find_pre_despacho?fecha_desde=YYYY-MM-DD       (array JSON, ~30 s, 10 MB)
 *   Marca     POST pallet/find_by_as_csv  tipo=CI, no_despachados=1      (CSV ";" con columna Marca, ~33 s)
 *   "Fecha desde" = hoy AR − 2 años (igual que el Agente). Sin `pendiente_envio` = todos los estados.
 *
 * Foto completa: cada "Actualizar" reemplaza las dos tablas en una sola transacción
 * (staging → confirmar). Si algo falla, la foto vigente no se toca.
 *
 * Reglas (iguales al Panel):
 *   - Clientes pendiente = `pedido_gaci` no vacío y `remito` vacío.  Propios pendiente = `remito` vacío.
 *   - Marca = marca del contenedor (CSV de Contenedores, tipo CI). Si está pendiente y no figura ahí (las DP),
 *     la del seller del pedido que lleva adentro (pallet/{numero}/contenido_by_numero_as_dto) o, sin pedido,
 *     la del artículo principal en el catálogo (producto/find_by_paginated); si no → "Sin marca".
 *     En la base: `marca_wms` (texto del WMS) y `marca_id` (resuelto por `marcas.nombre_wms`;
 *     null → tipo sin_marca; desconocida → tipo sin_seller).
 *   - Código de cliente = dígitos iniciales de "250150 - NOMBRE (SUC)"; si no hay, `clienteCodigo` del WMS.
 *   - Nombre y canal del cliente: maestro `clientes` por código; si no está, el texto del WMS / "SIN CANAL".
 *   - Grupos (solo Propios): `grupos_clientes_miembros` del código (un cliente puede estar en varios).
 *
 * Tablas (supabase/migrations/*_pendiente_despacho.sql):
 *   despacho_clientes, despacho_propios                      foto vigente (RLS por marca, módulo 'despacho')
 *   ingesta_staging_despacho_clientes / _propios             staging de una ejecución
 * RPCs:
 *   ingesta_iniciar_despacho() → uuid                        permiso despacho.actualizar (o admin)
 *   despacho_cargar_lote(id, tabla, filas jsonb) → int       tabla 'despacho_clientes' | 'despacho_propios'
 *   despacho_confirmar(id, esperadas jsonb)                  swap atómico de las dos tablas
 *   despacho_pendientes(p_origen, p_marcas uuid[]) → jsonb   filas pendientes ya resueltas (cliente, canal, grupos)
 *   (ingesta_progreso / ingesta_fallar: los genéricos)
 */

export const ORIGENES_DESPACHO = ["clientes", "propios"] as const;
export const OrigenDespachoSchema = z.enum(ORIGENES_DESPACHO);
export type OrigenDespacho = z.infer<typeof OrigenDespachoSchema>;

export const TABLAS_DESPACHO = ["despacho_clientes", "despacho_propios"] as const;
export const TablaDespachoSchema = z.enum(TABLAS_DESPACHO);
export type TablaDespacho = z.infer<typeof TablaDespachoSchema>;

/** Años hacia atrás de "Fecha desde" (igual que el Agente del Panel). */
export const ANIOS_HACIA_ATRAS = 2;

/* ---------------- Filas de carga (snake_case = columnas de staging) ---------------- */

const texto = z.string().nullable();
/** Timestamp ISO del WMS ("2026-12-04T14:38:49.000+00:00") o null. */
const instante = z.string().nullable();

const Comunes = {
  numero: z.string().min(1),
  unidades: z.number().int(),
  tipo: texto,
  fecha: instante,
  estado: texto,
  /** Texto del WMS tal cual ("250150 - NOMBRE (SUC)"), recortado. */
  cliente_wms: texto,
  /** Código numérico del cliente o null. */
  codigo_cliente: texto,
  curva: texto,
  ubicacion: texto,
  remito: texto,
  /** Marca del contenedor según el CSV de Contenedores (null = sin match). */
  marca_wms: texto,
};

/** pallet/find_bandeja_comercial → despacho_clientes. */
export const FilaDespachoClienteSchema = z.object({
  ...Comunes,
  pedido_gaci: texto,
  cant_cajas: z.number().int().nullable(),
  nro_master: texto,
  temporada: texto,
  fecha_envio_gaci: instante,
  f_remito: instante,
  ped_repo: texto,
  est_repo: texto,
});
export type FilaDespachoCliente = z.infer<typeof FilaDespachoClienteSchema>;

/** pallet/find_pre_despacho → despacho_propios. */
export const FilaDespachoPropioSchema = z.object(Comunes);
export type FilaDespachoPropio = z.infer<typeof FilaDespachoPropioSchema>;

export const FILA_DESPACHO_SCHEMA_DE_TABLA = {
  despacho_clientes: FilaDespachoClienteSchema,
  despacho_propios: FilaDespachoPropioSchema,
} as const satisfies Record<TablaDespacho, z.ZodType>;

/* ---------------- Lectura: GET /api/despacho/pendientes ---------------- */

/** Una caja pendiente de despacho, con cliente/canal/grupos ya resueltos. */
export const CajaPendienteSchema = z.object({
  numero: z.string(),
  /** Nombre de la marca del tablero ("Sin marca" si el contenedor no tiene marca). */
  marca: z.string(),
  /** "SIN CODIGO" si el texto del WMS no trae código. */
  codigoCliente: z.string(),
  /** Nombre del maestro de clientes; si no está, el texto del WMS (o "SIN CLIENTE"). */
  cliente: z.string(),
  /** "SIN CANAL" si el cliente no está en el maestro o no tiene canal. */
  canal: z.string(),
  /** "SIN TIPO" si falta. */
  tipo: z.string(),
  /** "SIN CURVA" si falta. */
  curva: z.string(),
  /** Solo Clientes ("SIN TEMPORADA" si falta); null en Propios. */
  temporada: z.string().nullable(),
  unidades: z.number().int(),
  /** Grupos de despacho del cliente (solo Propios; vacío en Clientes). */
  grupos: z.array(z.string()),
});
export type CajaPendiente = z.infer<typeof CajaPendienteSchema>;

export const PendientesDespachoResponseSchema = z.object({
  origen: OrigenDespachoSchema,
  /** Fin de la última actualización OK (null si nunca se actualizó). */
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  /** Cajas del WMS en la foto (antes de filtrar pendientes), para mostrar "N de M". */
  totalFoto: z.number().int().nonnegative(),
  filas: z.array(CajaPendienteSchema),
});
export type PendientesDespachoResponse = z.infer<typeof PendientesDespachoResponseSchema>;

/* ---------------- Endpoints y query keys ---------------- */

export const DESPACHO_API = {
  /** POST (sin body) → `Ejecucion` (200) o `IngestaError`. */
  actualizar: "/api/ingesta/despacho",
  /** GET `EstadoIngestaResponse`. */
  estado: "/api/ingesta/despacho/estado",
  /** GET `?origen=clientes|propios[&marca=<uuid|todas>]` → `PendientesDespachoResponse`. */
  pendientes: "/api/despacho/pendientes",
} as const;

/** Convención F4/F5: los datos cuelgan de ["datos", "despacho", ...] (los invalida "Actualizar"). */
export const despachoKeys = {
  pendientes: (origen: OrigenDespacho, marca: string) => ["datos", "despacho", origen, marca] as const,
};

/** Permiso de pantalla de cada origen. */
export const PERMISO_DE_ORIGEN = {
  clientes: "despacho.clientes",
  propios: "despacho.propios",
} as const satisfies Record<OrigenDespacho, string>;
