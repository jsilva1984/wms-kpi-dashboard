// Solo servidor.

import { z } from "zod";

import { EnteroPgSchema } from "@/lib/noecom/mapear";
import type {
  FilaPendienteEcom,
  FilaPorFechaEcom,
  FilaPorPedidoEcom,
  ResumenEcomCanalResponse,
  ResumenEcomResponse,
} from "@/schemas/ecom/ecom";
import { EtapaEcomSchema } from "@/schemas/ecom/ecom";
import { CanalEcomSchema } from "@/schemas/ingesta/ingesta";

/**
 * Filas crudas (snake_case) de las funciones `ecom_*`, validadas y mapeadas a camelCase
 * con el tipo del contrato. Bigint de PostgREST (number o string) → `Number()` vía `EnteroPgSchema`.
 */

const FechaPgSchema = z.iso.date().nullable();

/** Texto con default si llega null/vacío. */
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

const totales = {
  ...sumas,
  canceladas_cliente: EnteroPgSchema,
  canceladas_sin_stock: EnteroPgSchema,
  pedidos: EnteroPgSchema,
};

/* ---------------- ecom_resumen ---------------- */

export type FilaMarcaResumenEcom = ResumenEcomResponse["marcas"][number];

export const ResumenEcomRowSchema = z
  .object({ marca_id: z.uuid(), ...totales })
  .transform(
    (r): FilaMarcaResumenEcom => ({
      marcaId: r.marca_id,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
      canceladasCliente: r.canceladas_cliente,
      canceladasSinStock: r.canceladas_sin_stock,
      pedidos: r.pedidos,
    }),
  );

/* ---------------- ecom_resumen_canal ---------------- */

export type FilaCanalEcom = ResumenEcomCanalResponse["canales"][number];

export const ResumenEcomCanalRowSchema = z
  .object({ canal: CanalEcomSchema, ...totales })
  .transform(
    (r): FilaCanalEcom => ({
      canal: r.canal,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
      canceladasCliente: r.canceladas_cliente,
      canceladasSinStock: r.canceladas_sin_stock,
      pedidos: r.pedidos,
    }),
  );

/* ---------------- ecom_fechas ---------------- */

/** jsonb `(date|null)[]`; null (o jsonb null) = sin filas. */
export const FechasEcomRpcSchema = z
  .array(FechaPgSchema)
  .nullable()
  .transform((v) => v ?? []);

/* ---------------- ecom_por_fecha ---------------- */

export const PorFechaEcomRowSchema = z
  .object({ fecha: FechaPgSchema, marca_id: z.uuid(), canal: CanalEcomSchema, ...sumas })
  .transform(
    (r): FilaPorFechaEcom => ({
      fecha: r.fecha,
      marcaId: r.marca_id,
      canal: r.canal,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
    }),
  );

/* ---------------- ecom_por_pedidos ---------------- */

export const PorPedidoEcomRowSchema = z
  .object({
    pedido: z.string(),
    nombre_pedido: z.string().nullable(),
    marca_id: z.uuid(),
    canal: CanalEcomSchema,
    sector: textoO("SIN SECTOR"),
    fecha: FechaPgSchema,
    ...sumas,
  })
  .transform(
    (r): FilaPorPedidoEcom => ({
      pedido: r.pedido,
      nombrePedido: r.nombre_pedido,
      marcaId: r.marca_id,
      canal: r.canal,
      sector: r.sector,
      fecha: r.fecha,
      uni: r.uni,
      pick: r.pick,
      sep: r.sep,
    }),
  );

/* ---------------- ecom_pendientes ---------------- */

export const PendienteEcomRowSchema = z
  .object({
    pedido: z.string(),
    nombre_pedido: z.string().nullable(),
    marca_id: z.uuid(),
    canal: CanalEcomSchema,
    sector: textoO("SIN SECTOR"),
    piso: textoO("-"),
    same_day: z.boolean().nullable(),
    fecha: FechaPgSchema,
    dias: z.number().int().nullable(),
    etapa: EtapaEcomSchema,
    estado: z.string(),
    plan: EnteroPgSchema,
    ...sumas,
  })
  .transform(
    (r): FilaPendienteEcom => ({
      pedido: r.pedido,
      nombrePedido: r.nombre_pedido,
      marcaId: r.marca_id,
      canal: r.canal,
      sector: r.sector,
      piso: r.piso,
      sameDay: r.same_day === true,
      fecha: r.fecha,
      dias: r.dias,
      etapa: r.etapa,
      estado: r.estado,
      uni: r.uni,
      plan: r.plan,
      pick: r.pick,
      sep: r.sep,
    }),
  );
