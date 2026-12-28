// Planificar pedidos No Ecom, Bolsas: los grupos de insumos (GRUPOS_BOLSAS) se planifican con una ola del WMS por local,
// en todas las marcas. Reglas puras: no tocan la base ni el WMS.

import { MAX_LARGO_NOMBRE_OLA, SIN_GRUPO_CLIENTE, type LineaGrt, type ModoGrt, type TipoGrt } from "@/schemas/planificacion/grt";

import { esMarcaAwada } from "./grtAwada";
import { compararTiendas, esGrupoBolsas, type FiltroB2b } from "./grtReglas";

const espacios = (v: string) => v.replace(/\s+/g, " ").trim();
/** Razón social pegada al final del nombre del local ("SOLEIL PREMIUM OUTLET CHEEK S.A."). */
const RAZON_CHEEK = /\s*\bCHEEK\s+S\.?\s?A\.?\s*$/;
/** Los clientes tienen códigos de 6 dígitos y su nombre es "<razón social> - <local>", al revés que los locales. */
const esCodigoDeCliente = (tienda: string) => /^\d{6,}$/.test(tienda.trim());

/**
 * Nombre corto del local para la ola: sin la razón social. Locales propios y franquicias la llevan atrás
 * ("CABALLITO - CHEEK S.A." → CABALLITO, "CQ-AZUL-VILLANUEVA JUAN IGNACIO" → CQ AZUL); los clientes, adelante
 * ("BENFI S.A. - CQ MENDOZA CENTRO" → CQ MENDOZA CENTRO). Se quita CHK (Cheeky no se aclara) y AW (lo agrega el nombre
 * de la ola); CQ, ET5 y E5 quedan. Sin nombre en el maestro: "TIENDA <código>".
 */
export function nombreCortoLocal(tienda: string, tiendaNombre: string): string {
  const crudo = espacios(tiendaNombre.toUpperCase()).replace(/[\s-]+$/, "");
  const sinNombre = `TIENDA ${tienda.trim()}`;
  if (crudo === "" || crudo === "SIN CLIENTE") return sinNombre;
  let local: string;
  if (esCodigoDeCliente(tienda)) {
    const entreParentesis = crudo.match(/\(((?:CHK|CQ|AW|E5)\b[^)]*)\)?$/)?.[1];
    const partes = crudo.split(/\s+-\s*|-\s+/).filter(Boolean);
    const pegado = crudo.match(/^\S+\s.*-([^-]+)$/)?.[1];
    local = entreParentesis ?? (partes.length > 1 ? (partes[partes.length - 1] ?? crudo) : (pegado ?? crudo));
  } else {
    const m = crudo.match(/^(CQ|AW|ET5|E)-\s*(.+)$/);
    const prefijo = m?.[1] ?? "";
    const resto = m?.[2] ?? crudo;
    const cabeza = (resto.split("-")[0] ?? resto).replace(/\s*\([^)]*\)?\s*$/, "").replace(RAZON_CHEEK, "");
    local = prefijo === "" ? cabeza : `${prefijo}${prefijo === "E" ? "-" : " "}${cabeza}`;
  }
  return espacios(local).replace(/^(CHK|AW)[\s-]+/, "") || sinNombre;
}

/** Nombre por defecto de la ola: "BOLSAS CABALLITO"; en AWADA siempre empieza con AW: "AW BOLSAS DOT BAIRES". */
export const nombreSugeridoBolsas = (tienda: string, tiendaNombre: string, seller: string): string =>
  `${esMarcaAwada(seller) ? "AW " : ""}BOLSAS ${nombreCortoLocal(tienda, tiendaNombre)}`.slice(0, MAX_LARGO_NOMBRE_OLA).trimEnd();

/** Un local con insumos pendientes = un plan = una ola. En B2B se separa además por modalidad (PES y Retira). */
export interface LocalBolsas {
  /** Clave estable de la fila (marca, tienda y modalidad B2B). */
  clave: string;
  tienda: string;
  tiendaNombre: string;
  /** Grupos de clientes de sus líneas, de más a menos unidades: el local se muestra en el primero (una sola fila). */
  gruposCliente: [string, ...string[]];
  marcaId: string;
  seller: string;
  tipo: TipoGrt;
  /** Modalidad B2B; null en Reposición. */
  b2b: FiltroB2b | null;
  nombreSugerido: string;
  lineas: LineaGrt[];
  pedidos: number;
  unidades: number;
}

/** Grupos de clientes de unas líneas, de más a menos unidades pendientes (a igualdad, alfabético). */
function gruposPorUnidades(lineas: readonly LineaGrt[]): [string, ...string[]] {
  const u = new Map<string, number>();
  for (const l of lineas) u.set(l.grupoCliente, (u.get(l.grupoCliente) ?? 0) + l.uniPend);
  const [primero, ...resto] = [...u].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
  return [primero ?? SIN_GRUPO_CLIENTE, ...resto];
}

export interface GrupoBolsas {
  grupoCliente: string;
  locales: LocalBolsas[];
  unidades: number;
}

/**
 * Separa los locales por grupo de clientes, solo para verlos: cada local va una vez (sigue siendo una fila y una ola).
 * Grupos en orden alfabético con SIN_GRUPO_CLIENTE al final, como el árbol de mercadería; respeta el orden de locales.
 */
export function agruparPorGrupoCliente(locales: readonly LocalBolsas[]): GrupoBolsas[] {
  const grupos = new Map<string, GrupoBolsas>();
  for (const l of locales) {
    const [grupoCliente] = l.gruposCliente;
    const g = grupos.get(grupoCliente) ?? { grupoCliente, locales: [], unidades: 0 };
    grupos.set(grupoCliente, g);
    g.locales.push(l);
    g.unidades += l.unidades;
  }
  const alFinal = (g: GrupoBolsas) => Number(g.grupoCliente === SIN_GRUPO_CLIENTE);
  return [...grupos.values()].sort((a, b) => alFinal(a) - alFinal(b) || a.grupoCliente.localeCompare(b.grupoCliente));
}

/** Locales con bolsas pendientes de un modo (AWADA u otras marcas) y un tipo, por número de tienda. */
export function localesBolsas(lineas: readonly LineaGrt[], modo: ModoGrt, tipo: TipoGrt): LocalBolsas[] {
  const locales = new Map<string, LineaGrt[]>();
  for (const l of lineas) {
    if (!esGrupoBolsas(l.grupo) || l.pickeado || l.tipoOrden !== tipo || esMarcaAwada(l.seller) !== (modo === "awada")) continue;
    const modalidad = tipo === "B2B" ? [l.pes ? "pes" : "no-pes", l.retira ? "retira" : "transporte"] : [];
    const clave = [l.marcaId, l.tienda, ...modalidad].join("|");
    const lista = locales.get(clave) ?? [];
    lista.push(l);
    locales.set(clave, lista);
  }
  const out: LocalBolsas[] = [];
  for (const [clave, ls] of locales) {
    const [p] = ls;
    if (!p) continue;
    ls.sort((a, b) => a.pedido.localeCompare(b.pedido) || a.grupo.localeCompare(b.grupo));
    out.push({
      clave,
      tienda: p.tienda,
      tiendaNombre: p.tiendaNombre,
      gruposCliente: gruposPorUnidades(ls),
      marcaId: p.marcaId,
      seller: p.seller,
      tipo,
      b2b: tipo === "B2B" ? { esPes: p.pes, retira: p.retira } : null,
      nombreSugerido: nombreSugeridoBolsas(p.tienda, p.tiendaNombre, p.seller),
      lineas: ls,
      pedidos: new Set(ls.map((l) => l.pedido)).size,
      unidades: ls.reduce((s, l) => s + l.uniPend, 0),
    });
  }
  return out.sort((a, b) => compararTiendas(a.tienda, b.tienda) || a.clave.localeCompare(b.clave));
}
