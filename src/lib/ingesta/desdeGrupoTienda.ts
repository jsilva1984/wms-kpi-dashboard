import type { FilaGrupoPedido, FilaGrupoTienda, FilaTiendaDestino } from "@/schemas/ingesta/ingesta";

/**
 * No Ecom con UNA sola lectura del WMS (`pedido/find_resumen_grupo_tienda_by`).
 *
 * Las grillas "por grupo" y "por tienda" son agregaciones de la de grupo + tienda: validado el
 * 2026-12-11 contra los tres reportes leídos por separado (4.229 claves pedido × grupo × marca ×
 * estado × tipo × fecha × OOLL × retira y 8.921 claves pedido × tienda × … con unidades
 * idénticas; mismas tiendas por pedido). Solo difieren el `sector` (grupo+tienda trae algunas
 * líneas sin sector) y a veces el texto del seller; ninguna pantalla de No Ecom los usa.
 * `tracking_pedido` no existe en grupo+tienda: queda null (no lo usa ninguna lectura).
 */

type Cantidades = Pick<FilaGrupoPedido, "uni" | "uni_plan" | "uni_pick" | "uni_sep" | "uni_pend">;

function sumar(acc: Cantidades, f: Cantidades): void {
  acc.uni += f.uni;
  acc.uni_plan += f.uni_plan;
  acc.uni_pick += f.uni_pick;
  acc.uni_sep += f.uni_sep;
  acc.uni_pend += f.uni_pend;
}

const SEP = "\u0001";
const clave = (valores: readonly (string | null)[]): string => valores.map((v) => v ?? "").join(SEP);

/**
 * grupo_pedidos = grupo+tienda agregado por pedido, grupo, tipo, nombre, seller, estado, fecha,
 * OOLL y retira (sin la tienda). Sector: el primero no vacío del grupo. Orden: primera aparición.
 */
export function grupoPedidosDesdeGrupoTienda(filas: readonly FilaGrupoTienda[]): FilaGrupoPedido[] {
  const porClave = new Map<string, FilaGrupoPedido>();
  for (const f of filas) {
    const k = clave([
      f.pedido, f.grupo, f.tipo, f.nombre_pedido, f.seller, f.estado_pedido, f.fecha_creacion,
      f.ooll_asignado, f.es_retira,
    ]);
    const acc = porClave.get(k);
    if (acc) {
      sumar(acc, f);
      if (acc.sector === null && f.sector !== null) acc.sector = f.sector;
      continue;
    }
    porClave.set(k, {
      tipo: f.tipo,
      pedido: f.pedido,
      nombre_pedido: f.nombre_pedido,
      grupo: f.grupo,
      sector: f.sector,
      uni: f.uni,
      uni_plan: f.uni_plan,
      uni_pick: f.uni_pick,
      uni_sep: f.uni_sep,
      uni_pend: f.uni_pend,
      seller: f.seller,
      estado_pedido: f.estado_pedido,
      fecha_creacion: f.fecha_creacion,
      ooll_asignado: f.ooll_asignado,
      es_retira: f.es_retira,
    });
  }
  return [...porClave.values()];
}

/**
 * tiendas_destino = grupo+tienda agregado por pedido, tienda, tipo, nombre, seller, estado, fecha
 * y OOLL (sin el grupo). Sector: el primero no vacío. Orden: primera aparición.
 */
export function tiendasDestinoDesdeGrupoTienda(filas: readonly FilaGrupoTienda[]): FilaTiendaDestino[] {
  const porClave = new Map<string, FilaTiendaDestino>();
  for (const f of filas) {
    const k = clave([
      f.pedido, f.tienda, f.tipo, f.nombre_pedido, f.seller, f.estado_pedido, f.fecha_creacion,
      f.ooll_asignado,
    ]);
    const acc = porClave.get(k);
    if (acc) {
      sumar(acc, f);
      if (acc.sector === null && f.sector !== null) acc.sector = f.sector;
      continue;
    }
    porClave.set(k, {
      tipo: f.tipo,
      tracking_pedido: null,
      pedido: f.pedido,
      nombre_pedido: f.nombre_pedido,
      tiendas_destino: f.tienda,
      sector: f.sector,
      uni: f.uni,
      uni_plan: f.uni_plan,
      uni_pick: f.uni_pick,
      uni_sep: f.uni_sep,
      uni_pend: f.uni_pend,
      seller: f.seller,
      estado_pedido: f.estado_pedido,
      fecha_creacion: f.fecha_creacion,
      ooll_asignado: f.ooll_asignado,
    });
  }
  return [...porClave.values()];
}
