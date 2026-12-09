import { diaDeGrupoCliente, metricas } from "@/lib/reglas/noecom";
import type { TipoPedido } from "@/schemas/ingesta/ingesta";
import type { FilaPorCliente, Sumas } from "@/schemas/noecom/noecom";

/**
 * Por Clientes (spec §6.4): árbol grupo de clientes → tienda → pedido → grupo de mercadería,
 * con uni/pick/sep sumados en cada nivel. Cada tienda de un pedido cae en SU grupo de
 * clientes: un pedido repartido aparece en varios grupos.
 */

export type AvanceTienda = "todas" | "pendientes" | "completas";

export type GrupoMercaderiaNodo = Sumas & { grupo: string };

export type PedidoNodo = Sumas & {
  pedido: string;
  nombrePedido: string | null;
  fecha: string | null;
  tipoPedido: TipoPedido;
  marcaId: string;
  /** Tiendas distintas del pedido (> 1 = repartido entre tiendas/grupos). */
  tiendasPedido: number;
  /** Alfabéticos. */
  grupos: GrupoMercaderiaNodo[];
};

export type TiendaNodo = Sumas & {
  tienda: string;
  cliente: string;
  canal: string;
  /** Del más viejo al más nuevo (sin fecha al final); desempate N° pedido. */
  pedidos: PedidoNodo[];
};

export type GrupoNodo = Sumas & {
  /** null = sin grupo (va al final). */
  grupoCliente: string | null;
  /** Día de despacho 1..5 (lunes..viernes) o null si el nombre no lo indica. */
  dia: number | null;
  /** Pedidos distintos entre todas sus tiendas (tras el filtro de avance). */
  pedidos: number;
  /** Mayor pendiente de separación primero; desempate nombre de cliente. */
  tiendas: TiendaNodo[];
};

const comparar = (a: string, b: string): number =>
  a.localeCompare(b, "es", { numeric: true, sensitivity: "base" });

const sumar = (t: Sumas, f: Sumas): void => {
  t.uni += f.uni;
  t.pick += f.pick;
  t.sep += f.sep;
};

const sumasDe = (hijos: readonly Sumas[]): Sumas => {
  const t: Sumas = { uni: 0, pick: 0, sep: 0 };
  for (const h of hijos) sumar(t, h);
  return t;
};

/** Completa = pendiente de pick y de sep en 0. */
function esCompleta(s: Sumas): boolean {
  const m = metricas(s);
  return m.pendPick === 0 && m.pendSep === 0;
}

function pasaAvance(s: Sumas, avance: AvanceTienda): boolean {
  if (avance === "todas") return true;
  return avance === "completas" ? esCompleta(s) : !esCompleta(s);
}

/* ---------------- Acumuladores internos ---------------- */

type PedidoAcc = Omit<PedidoNodo, "grupos"> & { grupos: Map<string, GrupoMercaderiaNodo> };
type TiendaAcc = Omit<TiendaNodo, "pedidos"> & { pedidos: Map<string, PedidoAcc> };

/** Clave del grupo de clientes (null = sin grupo). */
const claveGrupo = (g: string | null): string => (g === null ? "\u0000null" : `g:${g}`);

/* ---------------- Ordenamientos ---------------- */

function compararGrupos(a: GrupoNodo, b: GrupoNodo): number {
  // "Sin grupo" siempre al final.
  if (a.grupoCliente === null || b.grupoCliente === null) {
    if (a.grupoCliente === b.grupoCliente) return 0;
    return a.grupoCliente === null ? 1 : -1;
  }
  // Con día antes que sin día; entre días, lunes → viernes.
  if (a.dia !== b.dia) {
    if (a.dia === null) return 1;
    if (b.dia === null) return -1;
    return a.dia - b.dia;
  }
  return comparar(a.grupoCliente, b.grupoCliente);
}

function compararTiendas(a: TiendaNodo, b: TiendaNodo): number {
  return (
    metricas(b).pendSep - metricas(a).pendSep ||
    comparar(a.cliente, b.cliente) ||
    comparar(a.tienda, b.tienda)
  );
}

function compararPedidos(a: PedidoNodo, b: PedidoNodo): number {
  if (a.fecha !== b.fecha) {
    if (a.fecha === null) return 1;
    if (b.fecha === null) return -1;
    return a.fecha < b.fecha ? -1 : 1;
  }
  return comparar(a.pedido, b.pedido);
}

/* ---------------- agruparPorCliente ---------------- */

/**
 * Arma el árbol a partir de las filas (ya filtradas por rango, marca, canal, etc.).
 * El filtro de avance se aplica por TIENDA dentro de cada grupo; los grupos sin
 * tiendas no aparecen. Sumas de cada nivel recalculadas desde sus hijos.
 */
export function agruparPorCliente(
  filas: readonly FilaPorCliente[],
  avance: AvanceTienda = "todas",
): GrupoNodo[] {
  // grupo de clientes → tienda → pedido → grupo de mercadería
  const grupos = new Map<string, { grupoCliente: string | null; tiendas: Map<string, TiendaAcc> }>();

  for (const f of filas) {
    const kg = claveGrupo(f.grupoCliente);
    let g = grupos.get(kg);
    if (!g) {
      g = { grupoCliente: f.grupoCliente, tiendas: new Map() };
      grupos.set(kg, g);
    }

    let t = g.tiendas.get(f.tienda);
    if (!t) {
      t = { tienda: f.tienda, cliente: f.cliente, canal: f.canal, uni: 0, pick: 0, sep: 0, pedidos: new Map() };
      g.tiendas.set(f.tienda, t);
    }

    const kp = `${f.marcaId}|${f.pedido}`;
    let p = t.pedidos.get(kp);
    if (!p) {
      p = {
        pedido: f.pedido,
        nombrePedido: f.nombrePedido,
        fecha: f.fecha,
        tipoPedido: f.tipoPedido,
        marcaId: f.marcaId,
        tiendasPedido: f.tiendasPedido,
        uni: 0,
        pick: 0,
        sep: 0,
        grupos: new Map(),
      };
      t.pedidos.set(kp, p);
    }

    const gm = p.grupos.get(f.grupo);
    if (gm) sumar(gm, f);
    else p.grupos.set(f.grupo, { grupo: f.grupo, uni: f.uni, pick: f.pick, sep: f.sep });
  }

  const salida: GrupoNodo[] = [];
  for (const g of grupos.values()) {
    const tiendas: TiendaNodo[] = [];
    for (const t of g.tiendas.values()) {
      const pedidos: PedidoNodo[] = [...t.pedidos.values()]
        .map((p) => {
          const gruposMerc = [...p.grupos.values()].sort((a, b) => comparar(a.grupo, b.grupo));
          return { ...p, ...sumasDe(gruposMerc), grupos: gruposMerc };
        })
        .sort(compararPedidos);
      const tienda: TiendaNodo = {
        tienda: t.tienda,
        cliente: t.cliente,
        canal: t.canal,
        ...sumasDe(pedidos),
        pedidos,
      };
      if (pasaAvance(tienda, avance)) tiendas.push(tienda);
    }
    if (tiendas.length === 0) continue;

    tiendas.sort(compararTiendas);
    const pedidosDistintos = new Set<string>();
    for (const t of tiendas) for (const p of t.pedidos) pedidosDistintos.add(`${p.marcaId}|${p.pedido}`);

    salida.push({
      grupoCliente: g.grupoCliente,
      dia: g.grupoCliente === null ? null : diaDeGrupoCliente(g.grupoCliente),
      ...sumasDe(tiendas),
      pedidos: pedidosDistintos.size,
      tiendas,
    });
  }
  return salida.sort(compararGrupos);
}
