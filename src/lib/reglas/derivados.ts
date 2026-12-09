/**
 * Columnas derivadas de No Ecom (contrato F3: `DerivadosPedido`, `DerivadosGrupoTienda`).
 * Puras: las usan tanto la ingesta (filas recién leídas del WMS) como el recálculo
 * después de un cambio de maestros, así ambos caminos dan exactamente lo mismo.
 */

import {
  resolverGrupoClienteUnico,
  resolverTiendaCliente,
  tipoPedido,
  type ClienteInfo,
} from "@/lib/reglas/noecom";
import type { DerivadosGrupoTienda, DerivadosPedido } from "@/schemas/ingesta/ingesta";

/** Maestros compartidos ya cargados en memoria. */
export type Maestros = {
  /** código de tienda → { nombre, canal } (defaults SIN NOMBRE / SIN CANAL). */
  clientes: ReadonlyMap<string, ClienteInfo>;
  /** código de tienda → nombres de los grupos de clientes a los que pertenece. */
  gruposPorCodigo: ReadonlyMap<string, readonly string[]>;
  /** Pedidos forzados a REMA. */
  remaManual: ReadonlySet<string>;
  /** pedido → nombre del grupo asignado a mano (gana siempre). */
  asignaciones: ReadonlyMap<string, string>;
};

export type LineaPedido = {
  pedido: string;
  nombre_pedido: string | null;
  fecha_creacion: string | null;
};

export type LineaTienda = { pedido: string; tiendas_destino: string | null };

export type LineaGrupoTienda = LineaPedido & { tienda: string | null };

/**
 * Derivados por pedido (grupo_pedidos). Nombre y fecha del pedido = los de su primera línea.
 * Tiendas del pedido = orden de aparición en `tiendas`, sin vacías ni duplicados.
 */
export function derivarPedidos(
  grupos: readonly LineaPedido[],
  tiendas: readonly LineaTienda[],
  m: Maestros,
): Map<string, DerivadosPedido> {
  const tiendasPorPedido = new Map<string, string[]>();
  for (const t of tiendas) {
    const codigo = t.tiendas_destino;
    if (!codigo) continue;
    const lista = tiendasPorPedido.get(t.pedido);
    if (!lista) tiendasPorPedido.set(t.pedido, [codigo]);
    else if (!lista.includes(codigo)) lista.push(codigo);
  }

  const salida = new Map<string, DerivadosPedido>();
  for (const linea of grupos) {
    if (salida.has(linea.pedido)) continue; // solo la primera línea define nombre/fecha
    // Orden estable (alfabético): el original no garantizaba orden y así la ingesta
    // (orden del WMS) y el recálculo (orden de la base) eligen siempre la misma tienda.
    const codigos = [...(tiendasPorPedido.get(linea.pedido) ?? [])].sort();
    const tienda = resolverTiendaCliente(codigos, m.clientes);
    salida.set(linea.pedido, {
      tipo_pedido: tipoPedido(linea.pedido, linea.nombre_pedido, m.remaManual),
      codigo_tienda: tienda.codigoTienda,
      cliente: tienda.nombre,
      canal: tienda.canal,
      grupo_cliente:
        m.asignaciones.get(linea.pedido) ??
        resolverGrupoClienteUnico(
          linea.nombre_pedido,
          m.gruposPorCodigo.get(tienda.codigoTienda) ?? [],
          linea.fecha_creacion,
        ),
    });
  }
  return salida;
}

/**
 * Derivados por fila de grupo_tienda_pedidos (mismo orden que la entrada).
 * El grupo de clientes se resuelve POR TIENDA (§6.4); `tiendas_pedido` = tiendas distintas
 * no vacías del pedido dentro de `filas`.
 */
export function derivarGrupoTienda(
  filas: readonly LineaGrupoTienda[],
  m: Maestros,
): DerivadosGrupoTienda[] {
  const tiendasPorPedido = new Map<string, Set<string>>();
  for (const f of filas) {
    if (!f.tienda) continue;
    const set = tiendasPorPedido.get(f.pedido);
    if (set) set.add(f.tienda);
    else tiendasPorPedido.set(f.pedido, new Set([f.tienda]));
  }

  return filas.map((f) => {
    const tienda = f.tienda ?? "";
    const info = tienda ? m.clientes.get(tienda) : undefined;
    return {
      tipo_pedido: tipoPedido(f.pedido, f.nombre_pedido, m.remaManual),
      cliente: info?.nombre ?? "SIN CLIENTE",
      canal: info?.canal ?? "SIN CANAL",
      grupo_cliente:
        m.asignaciones.get(f.pedido) ??
        resolverGrupoClienteUnico(
          f.nombre_pedido,
          m.gruposPorCodigo.get(tienda) ?? [],
          f.fecha_creacion,
        ),
      tiendas_pedido: tiendasPorPedido.get(f.pedido)?.size ?? 0,
    };
  });
}
