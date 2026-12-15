// Solo servidor.

import { z } from "zod";

import { WmsError } from "@/lib/wms/cliente";
import {
  FilaGrupoPedidoSchema,
  FilaGrupoTiendaSchema,
  FilaPedidoEcomSchema,
  FilaTiendaDestinoSchema,
  type FilaGrupoPedido,
  type FilaGrupoTienda,
  type FilaPedidoEcom,
  type FilaTiendaDestino,
  type TablaIngesta,
} from "@/schemas/ingesta/ingesta";
import type { WmsFilaCruda } from "@/schemas/wms/raw/pedidos";

/**
 * Mapeo de filas crudas del WMS → filas del contrato (portado de wms-reportes/
 * no-ecom-lectura.js y ecom-lectura.js). Cada fila se valida con su schema; una
 * fila inválida aborta la ingesta (no se reemplaza nada).
 */

/** Filtros de "Listado de pedidos" tal como los manda el WMS: solo Tipo = ECOM tiene valor. */
export const FILTROS_ECOM: Readonly<Record<string, string>> = {
  tracking_pedido: "",
  pedido: "",
  seller_id: "",
  canal: "",
  estado_pedido_id: "",
  estado_paquete_id: "",
  tracking_paquete: "",
  operador_logistico_asignado: "",
  fecha_distribucion_dd: "",
  fecha_distribucion_hh: "",
  tienda: "",
  tipo_orden: "ECOM",
  sku: "",
  sector: "",
  piso: "",
  // "0" = sin filtrar (incluye los same day).
  es_sameday: "0",
  mod_ecom: "",
};

/* ---------------- Helpers ---------------- */

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return String(v).trim() || null;
}

/** Número con coma o punto decimal; vacío o ilegible → null. */
function cantidad(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Unidades como entero. null/undefined/vacío → 0 (igual que el CSV exportado).
 * Un valor presente pero ilegible aborta la ingesta.
 */
function unidades(f: WmsFilaCruda, campo: string): number {
  const v = f[campo];
  if (v === null || v === undefined || String(v).trim() === "") return 0;
  const n = cantidad(v);
  if (n === null) {
    throw new WmsError(
      "WMS_ERROR",
      `El WMS mandó un valor ilegible en "${campo}" del pedido ${texto(f.nro_pedido) ?? "(sin número)"}.`,
    );
  }
  return Math.round(n);
}

/** 'YYYY-MM-DD' desde fecha_creacion, o desde fecha_creacion_str ('dd/mm/yyyy hh:mm:ss'). */
function fechaCreacion(f: WmsFilaCruda): string | null {
  const iso = texto(f.fecha_creacion);
  if (iso && /^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const dmy = texto(f.fecha_creacion_str);
  const m = dmy?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** Valida una fila contra el contrato; si no cumple → WMS_ERROR con el motivo. */
function validar<S extends z.ZodType>(
  schema: S,
  tabla: TablaIngesta,
  crudo: WmsFilaCruda,
  fila: unknown,
): z.output<S> {
  const parsed = schema.safeParse(fila);
  if (!parsed.success) {
    throw new WmsError(
      "WMS_ERROR",
      `Fila inválida para ${tabla} (pedido ${texto(crudo.nro_pedido) ?? "sin número"}): ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

/** Columnas comunes a las grillas por grupo y por tienda. */
function cantidadesYEstado(f: WmsFilaCruda) {
  return {
    sector: texto(f.sector),
    uni: unidades(f, "unidades"),
    uni_plan: unidades(f, "unidades_planificadas"),
    uni_pick: unidades(f, "unidades_pickeadas"),
    uni_sep: unidades(f, "unidades_separadas"),
    uni_pend: unidades(f, "unidades_restantes"),
    seller: texto(f.razon_social),
    estado_pedido: texto(f.estado_pedido),
    fecha_creacion: fechaCreacion(f),
    ooll_asignado: texto(f.operador_logistico_asignado),
  };
}

function grupoSinValidar(f: WmsFilaCruda) {
  return {
    tipo: texto(f.tipo_orden),
    pedido: texto(f.nro_pedido),
    nombre_pedido: texto(f.nombre),
    grupo: texto(f.grupo),
    ...cantidadesYEstado(f),
    es_retira: texto(f.retira_cliente),
  };
}

/* ---------------- Mappers ---------------- */

/** pedido/find_resumen_grupo_by → grupo_pedidos. */
export function aFilaGrupoPedido(f: WmsFilaCruda): FilaGrupoPedido {
  return validar(FilaGrupoPedidoSchema, "grupo_pedidos", f, grupoSinValidar(f));
}

/** pedido/find_resumen_tienda_by → tiendas_destino. */
export function aFilaTiendaDestino(f: WmsFilaCruda): FilaTiendaDestino {
  return validar(FilaTiendaDestinoSchema, "tiendas_destino", f, {
    tipo: texto(f.tipo_orden),
    tracking_pedido: texto(f.tracking_pedido),
    pedido: texto(f.nro_pedido),
    nombre_pedido: texto(f.nombre),
    tiendas_destino: texto(f.tienda),
    ...cantidadesYEstado(f),
  });
}

/** pedido/find_resumen_grupo_tienda_by → grupo_tienda_pedidos (grupo + tienda). */
export function aFilaGrupoTienda(f: WmsFilaCruda): FilaGrupoTienda {
  return validar(FilaGrupoTiendaSchema, "grupo_tienda_pedidos", f, {
    ...grupoSinValidar(f),
    tienda: texto(f.tienda),
  });
}

/** pedido/find_by (tipo_orden=ECOM) → pedidos_ecom. Booleanos como texto, tal cual el WMS. */
export function aFilaPedidoEcom(f: WmsFilaCruda): FilaPedidoEcom {
  return validar(FilaPedidoEcomSchema, "pedidos_ecom", f, {
    tipo: texto(f.tipo_orden),
    canal: texto(f.canal),
    tracking_pedido: texto(f.tracking_pedido),
    pedido: texto(f.nro_pedido),
    nombre_pedido: texto(f.nombre),
    piso: texto(f.piso),
    sector: texto(f.sector),
    sectores: texto(f.sector_unidades),
    uni: unidades(f, "unidades"),
    uni_plan: unidades(f, "unidades_planificadas"),
    uni_pick: unidades(f, "unidades_pickeadas"),
    uni_sep: unidades(f, "unidades_separadas"),
    uni_pend: unidades(f, "unidades_restantes"),
    uni_nc: unidades(f, "unidades_nc"),
    seller: texto(f.razon_social),
    estado_pedido: texto(f.estado_pedido),
    cancelado: texto(f.cancelado),
    sd: texto(f.es_sameday),
    tienda_destino: texto(f.tienda),
    fecha_creacion: fechaCreacion(f),
    tracking_paquete: texto(f.tracking_paquete),
    estado_paquete: texto(f.estado_paquete),
    ooll_asignado: texto(f.operador_logistico_asignado),
    patente_dist: texto(f.patente_distribucion),
    sucursal: texto(f.sucursal_nombre),
  });
}

/**
 * Tablas que se leen de las grillas de pedidos (No Ecom / Ecom). `productividad` (F6) tiene
 * su propia lectura y mapeo en src/lib/produccion/wms.ts.
 */
export type TablaPedidos = Exclude<
  TablaIngesta,
  "productividad" | "productividad_cd" | "despacho_clientes" | "despacho_propios" | "carga_inicial" | "remanentes"
>;

/** Tipo de fila de cada tabla. */
export type FilaDeTabla = {
  grupo_pedidos: FilaGrupoPedido;
  tiendas_destino: FilaTiendaDestino;
  grupo_tienda_pedidos: FilaGrupoTienda;
  pedidos_ecom: FilaPedidoEcom;
};

/** Mapper de cada tabla. */
export const MAPPER_DE_TABLA: { [T in TablaPedidos]: (f: WmsFilaCruda) => FilaDeTabla[T] } = {
  grupo_pedidos: aFilaGrupoPedido,
  tiendas_destino: aFilaTiendaDestino,
  grupo_tienda_pedidos: aFilaGrupoTienda,
  pedidos_ecom: aFilaPedidoEcom,
};
