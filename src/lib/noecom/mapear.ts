// Solo servidor.

import { z } from "zod";

import { TipoPedidoSchema } from "@/schemas/ingesta/ingesta";
import type {
  FilaMarcaResumen,
  FilaPorCliente,
  FilaPorFecha,
  FilaPendienteNoEcom,
  FilaPorPedido,
  PedidoGruposResponse,
  ResumenCanalResponse,
} from "@/schemas/noecom/noecom";

/**
 * Filas crudas (snake_case) de las funciones `noecom_*` y de `grupo_pedidos`,
 * validadas y mapeadas a camelCase con el tipo del contrato.
 * Los bigint de PostgREST pueden llegar como number o string: se convierten con `Number()`.
 */

/** Entero que puede venir como number, string (bigint) o null (→ 0). */
export const EnteroPgSchema = z
  .union([z.number(), z.string(), z.null()])
  .transform((v) => (v === null ? 0 : Number(v)))
  .pipe(z.number().int());

const FechaPgSchema = z.iso.date().nullable();
const TextoNullable = z.string().nullable();

/** Texto con default si llega null/vacío (defensivo: las columnas derivadas son NOT NULL). */
const textoO = (porDefecto: string) =>
  z
    .string()
    .nullable()
    .transform((v) => (v ?? "").trim() || porDefecto);

const sumas = {
  uni: EnteroPgSchema,
  pick: EnteroPgSchema,
  sep: EnteroPgSchema,
};

/* ---------------- noecom_resumen ---------------- */

export const ResumenRowSchema = z
  .object({ marca_id: z.uuid(), ...sumas, pedidos: EnteroPgSchema })
  .transform(
    (r): FilaMarcaResumen => ({
      marcaId: r.marca_id,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
      pedidos: r.pedidos,
    }),
  );

/* ---------------- noecom_resumen_canal ---------------- */

export type FilaCanal = ResumenCanalResponse["canales"][number];

export const ResumenCanalRowSchema = z
  .object({ canal: textoO("SIN CANAL"), ...sumas, pedidos: EnteroPgSchema })
  .transform(
    (r): FilaCanal => ({ canal: r.canal, uni: r.uni, pick: r.pick, sep: r.sep, pedidos: r.pedidos }),
  );

/* ---------------- noecom_opciones ---------------- */

export const OpcionesRpcSchema = z.object({
  fechas: z.array(FechaPgSchema),
  canales: z.array(z.string().nullable()),
});
export type OpcionesRpc = z.infer<typeof OpcionesRpcSchema>;

/* ---------------- noecom_semanal ---------------- */

export type FilaSemanalRpc = { fecha: string | null; marcaId: string; uni: number };

export const SemanalRowSchema = z
  .object({ fecha: FechaPgSchema, marca_id: z.uuid(), uni: EnteroPgSchema })
  .transform((r): FilaSemanalRpc => ({ fecha: r.fecha, marcaId: r.marca_id, uni: r.uni }));

/* ---------------- noecom_por_fecha ---------------- */

export const PorFechaRowSchema = z
  .object({
    fecha: FechaPgSchema,
    marca_id: z.uuid(),
    canal: textoO("SIN CANAL"),
    grupo: textoO("SIN GRUPO"),
    tipo_pedido: TipoPedidoSchema,
    ...sumas,
  })
  .transform(
    (r): FilaPorFecha => ({
      fecha: r.fecha,
      marcaId: r.marca_id,
      canal: r.canal,
      grupo: r.grupo,
      tipoPedido: r.tipo_pedido,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
    }),
  );

/* ---------------- noecom_por_pedidos ---------------- */

export const PorPedidoRowSchema = z
  .object({
    pedido: z.string(),
    grupo: textoO("SIN GRUPO"),
    nombre_pedido: TextoNullable,
    codigo_tienda: textoO("SIN TIENDA"),
    cliente: textoO("SIN CLIENTE"),
    grupo_cliente: TextoNullable,
    tipo_pedido: TipoPedidoSchema,
    marca_id: z.uuid(),
    canal: textoO("SIN CANAL"),
    fecha: FechaPgSchema,
    ...sumas,
  })
  .transform(
    (r): FilaPorPedido => ({
      pedido: r.pedido,
      grupo: r.grupo,
      nombrePedido: r.nombre_pedido,
      codigoTienda: r.codigo_tienda,
      cliente: r.cliente,
      grupoCliente: r.grupo_cliente,
      tipoPedido: r.tipo_pedido,
      marcaId: r.marca_id,
      canal: r.canal,
      fecha: r.fecha,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
    }),
  );

/* ---------------- noecom_por_clientes ---------------- */

export const PorClienteRowSchema = z
  .object({
    pedido: z.string(),
    nombre_pedido: TextoNullable,
    tienda: z.string(),
    cliente: textoO("SIN CLIENTE"),
    canal: textoO("SIN CANAL"),
    grupo_cliente: TextoNullable,
    grupo: textoO("SIN GRUPO"),
    tipo_pedido: TipoPedidoSchema,
    marca_id: z.uuid(),
    fecha: FechaPgSchema,
    tiendas_pedido: EnteroPgSchema,
    ...sumas,
  })
  .transform(
    (r): FilaPorCliente => ({
      pedido: r.pedido,
      nombrePedido: r.nombre_pedido,
      tienda: r.tienda,
      cliente: r.cliente,
      canal: r.canal,
      grupoCliente: r.grupo_cliente,
      grupo: r.grupo,
      tipoPedido: r.tipo_pedido,
      marcaId: r.marca_id,
      fecha: r.fecha,
      tiendasPedido: r.tiendas_pedido,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
    }),
  );

/* ---------------- grupo_pedidos (detalle de un pedido) ---------------- */

export type LineaPedidoGrupo = PedidoGruposResponse["lineas"][number] & { marcaId: string };

/** Línea cruda de `grupo_pedidos` SIN exclusiones; grupo vacío → "SIN GRUPO". */
export const LineaGrupoPedidoRowSchema = z
  .object({
    pedido: z.string(),
    marca_id: z.uuid(),
    grupo: textoO("SIN GRUPO"),
    nombre_pedido: TextoNullable,
    estado_pedido: TextoNullable,
    uni: EnteroPgSchema,
    uni_pick: EnteroPgSchema,
    uni_sep: EnteroPgSchema,
  })
  .transform(
    (r): LineaPedidoGrupo => ({
      marcaId: r.marca_id,
      grupo: r.grupo,
      nombrePedido: r.nombre_pedido,
      estadoPedido: r.estado_pedido,
      uni: r.uni,
      pick: r.uni_pick,
      sep: r.uni_sep,
    }),
  );

/* ---------------- noecom_pendientes ---------------- */

const DiasPgSchema = z.number().int().nullable();

export const PendienteNoEcomRowSchema = z
  .object({
    pedido: z.string(),
    grupo: textoO("SIN GRUPO"),
    nombre_pedido: TextoNullable,
    codigo_tienda: textoO("SIN TIENDA"),
    cliente: textoO("SIN CLIENTE"),
    grupo_cliente: TextoNullable,
    canal: textoO("SIN CANAL"),
    tipo_pedido: TipoPedidoSchema,
    marca_id: z.uuid(),
    fecha: FechaPgSchema,
    dias: DiasPgSchema,
    uni: EnteroPgSchema,
    plan: EnteroPgSchema,
    pend: EnteroPgSchema,
  })
  .transform(
    (r): FilaPendienteNoEcom => ({
      pedido: r.pedido,
      grupo: r.grupo,
      nombrePedido: r.nombre_pedido,
      codigoTienda: r.codigo_tienda,
      cliente: r.cliente,
      grupoCliente: r.grupo_cliente,
      canal: r.canal,
      tipoPedido: r.tipo_pedido,
      marcaId: r.marca_id,
      fecha: r.fecha,
      dias: r.dias,
      uni: r.uni,
      plan: r.plan,
      pend: r.pend,
    }),
  );
