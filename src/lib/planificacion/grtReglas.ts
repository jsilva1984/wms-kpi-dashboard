// Planificar pedidos No Ecom (Pedidos por GR&T, Reposición y B2B): reglas puras de los planes y del árbol de la
// pantalla. Port de applogistica/dashboard-logistico/src/lib/planificarGrt.ts SIN lo de AWADA (F4) ni lo de pedidos
// en revisión (F2). Nada de acá toca la base ni el WMS: se puede usar en el navegador.
//
// Un plan es de UNA sola marca y UN solo tipo; se planifica en el WMS como una ola por subola (grupo de producto),
// todas con el nombre del plan, salvo la de CAL/PERF que puede llevar su propio nombre.

import { SIN_GRUPO_CLIENTE, SUBOLA_CAL_PERF, type CerrarPlanBody, type ClaveLinea, type LineaGrt, type TipoGrt } from "@/schemas/planificacion/grt";

/** Clave única de una línea del WMS (pedido + grupo + tienda). */
export const claveLinea = (l: { pedido: string; grupo: string; tienda: string }): string => `${l.pedido}\u0001${l.grupo}\u0001${l.tienda}`;

// ---------------------------------------------------------------------------------------------
// Grupos, pedidos y marcas
// ---------------------------------------------------------------------------------------------

/**
 * Grupos que no se planifican por acá: materiales de vidriera, empaque, packaging y promoción, no mercadería que se
 * pickee. No se leen del WMS ni se muestran en el árbol.
 */
export const GRUPOS_NO_PLANIFICABLES: readonly string[] = ["VIDRIERA", "MATERIALES EMPAQUE", "PACKAGING", "PROMOCION"];

/** false para los grupos que no se planifican (ver GRUPOS_NO_PLANIFICABLES). */
export const esGrupoPlanificable = (grupo: string | null | undefined): boolean => !GRUPOS_NO_PLANIFICABLES.includes((grupo ?? "").trim().toUpperCase());

const GRUPO_CALZADO = "SHOES";
const GRUPO_ACCESORIOS = "ACCESORIOS";

// COS como palabra suelta ("CHK COS", "CHK-FRA-COS"); no cuenta dentro de otra palabra ("ARCOS").
const PALABRA_COS = /(^|[^A-Za-z0-9])COS([^A-Za-z0-9]|$)/i;

/** true si el nombre del pedido marca un pedido de cosmética (lleva COS como palabra). */
export const esPedidoCos = (nombrePedido: string | null | undefined): boolean => PALABRA_COS.test(nombrePedido ?? "");

/** true si el pedido es de tipo PES: el número empieza con PES y sigue una numeración (por ejemplo PES0000003253). */
export const esPedidoPes = (pedido: string | null | undefined): boolean => /^PES\d+$/i.test((pedido ?? "").trim());

/** true si el seller es AWADA: se planifica desde su propio modo (F4) y esta pantalla la excluye. */
export const esMarcaAwada = (seller: string | null | undefined): boolean => (seller ?? "").trim().toUpperCase() === "AWADA";

/**
 * Subola (grupo de la ola del WMS) de una línea: CAL/PERF para calzado y para los accesorios de los pedidos de
 * cosmética; si no, su grupo.
 */
export function subolaDeLinea(grupo: string, nombrePedido: string | null): string {
  const g = grupo.trim().toUpperCase();
  if (g === GRUPO_CALZADO) return SUBOLA_CAL_PERF;
  if (g === GRUPO_ACCESORIOS && esPedidoCos(nombrePedido)) return SUBOLA_CAL_PERF;
  return grupo.trim();
}

// ---------------------------------------------------------------------------------------------
// Nombres por defecto de las olas. El nombre del plan (y de todas sus olas, salvo CAL/PERF) es
// "<grupo de clientes> <marca>", por ejemplo "MIE CHK"; la ola de CAL/PERF lleva "C/P" en el medio
// ("MIE C/P CHK"). Se pueden editar antes de cerrar el plan.
// ---------------------------------------------------------------------------------------------

const ABREVIATURA_MARCA: Record<string, string> = { CHEEKY: "CHK", CQQTQ: "CQ", AWADA: "AWA", FLY: "FLY" };

const sinAcentos = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Abreviatura de la marca en los nombres de ola: CHEEKY → CHK, CQQTQ → CQ; otra marca, sus tres primeras letras. */
export function abreviaturaMarca(seller: string): string {
  const m = seller.trim().toUpperCase();
  return ABREVIATURA_MARCA[m] ?? (m.slice(0, 3) || "S/M");
}

/**
 * Abreviatura de un grupo de clientes de Despacho: "Miercoles Propios" → MIE, "Viernes Propios 2" → VIE 2,
 * "Franquicias 3" → FRA 3 (lunes LUN, martes MAR, jueves JUE). Un grupo con otro nombre queda con su nombre en
 * mayúsculas (recortado).
 */
export function abreviaturaGrupoCliente(grupoCliente: string): string {
  if (grupoCliente === SIN_GRUPO_CLIENTE) return "S/G";
  const g = sinAcentos(grupoCliente).trim().toLowerCase();
  const numero = g.match(/(\d+)\s*$/)?.[1];
  const dias: [RegExp, string][] = [
    [/^lunes/, "LUN"],
    [/^martes/, "MAR"],
    [/^miercoles/, "MIE"],
    [/^jueves/, "JUE"],
  ];
  for (const [regex, abreviatura] of dias) if (regex.test(g)) return abreviatura;
  if (/^viernes/.test(g)) return numero ? `VIE ${numero}` : "VIE";
  if (/^franquicia/.test(g)) return numero ? `FRA ${numero}` : "FRA";
  return grupoCliente.trim().toUpperCase().slice(0, 12) || "S/G";
}

/**
 * Nombres por defecto de un plan según los grupos de clientes de sus líneas y su marca: el del plan ("MIE CHK") y
 * el de la ola de CAL/PERF ("MIE C/P CHK"). Si el plan junta varios grupos de clientes van todos, unidos con "+"
 * ("MIE+JUE CHK"). B2B no se nombra por grupo de clientes sino por modalidad ("PES RETIRA CQ", "TRANSP CHK").
 */
export function nombresSugeridosDePlan(
  gruposCliente: string[],
  seller: string,
  b2b: { esPes: boolean; retira: boolean } | null
): { nombre: string; nombreCalPerf: string } {
  const m = abreviaturaMarca(seller);
  if (b2b) {
    const prefijo = `${b2b.esPes ? "PES " : ""}${b2b.retira ? "RETIRA" : "TRANSP"}`;
    return { nombre: `${prefijo} ${m}`, nombreCalPerf: `${prefijo} C/P ${m}` };
  }
  const abreviaturas = [...new Set(gruposCliente.map(abreviaturaGrupoCliente))].sort();
  const grupos = abreviaturas.length > 0 ? abreviaturas.join("+") : "S/G";
  return { nombre: `${grupos} ${m}`, nombreCalPerf: `${grupos} C/P ${m}` };
}

/** Nombre con el que se manda al WMS la ola de una subola: la de CAL/PERF puede llevar su propio nombre. */
export const nombreDeOla = (plan: { nombre: string; nombreCalPerf: string | null }, subola: string): string =>
  subola === SUBOLA_CAL_PERF && plan.nombreCalPerf ? plan.nombreCalPerf : plan.nombre;

// ---------------------------------------------------------------------------------------------
// Árbol de la pantalla
// ---------------------------------------------------------------------------------------------

/** Modalidad de un pedido B2B por la que se separan los planes: PES o no, y Retira o Transporte. */
export type FiltroB2b = { esPes: boolean; retira: boolean };

const coincideConFiltroB2b = (l: Pick<LineaGrt, "pes" | "retira">, f: FiltroB2b) => l.pes === f.esPes && l.retira === f.retira;

/** true si la línea es del tipo pedido y, en B2B con filtro, de la modalidad elegida. */
const pasaTipoYModalidad = (l: Pick<LineaGrt, "tipoOrden" | "pes" | "retira">, tipo: TipoGrt, b2b: FiltroB2b | null) =>
  l.tipoOrden === tipo && !(tipo === "B2B" && b2b && !coincideConFiltroB2b(l, b2b));

export interface NodoTienda {
  tienda: string;
  /** Nombre de la tienda (= tiendaNombre de sus líneas). */
  nombre: string;
  lineas: LineaGrt[];
  uniPend: number;
}

export interface NodoGrupoCliente {
  grupoCliente: string;
  tiendas: NodoTienda[];
  lineas: number;
  uniPend: number;
}

/**
 * Marcas que tienen líneas del tipo (y de la modalidad B2B) pedidos, con cuántas líneas tiene cada una, de la que más
 * tiene a la que menos. Se agrupa por marcaId; el seller es el texto a mostrar. AWADA no aparece (tiene su propio modo).
 */
export function marcasDisponibles(lineas: LineaGrt[], tipo: TipoGrt, b2b: FiltroB2b | null): { seller: string; marcaId: string; lineas: number }[] {
  const cuenta = new Map<string, { seller: string; marcaId: string; lineas: number }>();
  for (const l of lineas) {
    if (!pasaTipoYModalidad(l, tipo, b2b) || esMarcaAwada(l.seller)) continue;
    const actual = cuenta.get(l.marcaId);
    if (actual) actual.lineas++;
    else cuenta.set(l.marcaId, { seller: l.seller, marcaId: l.marcaId, lineas: 1 });
  }
  return [...cuenta.values()].sort((a, b) => b.lineas - a.lineas || a.seller.localeCompare(b.seller));
}

/**
 * Grupos de mercadería de las líneas que NO son CAL/PERF (las de CAL/PERF ya tienen su propio filtro y no se filtran
 * por grupo), con cuántas líneas tiene cada uno, del que más tiene al que menos. Cuenta solo las líneas del tipo (y de
 * la modalidad B2B) pedidos y sin las que ya están en un plan. No mira la marca elegida (la lista de marcas sale de las
 * líneas que pasan este filtro, así que filtrar por marca sería circular), pero sí deja afuera AWADA, que esta pantalla
 * no muestra.
 */
export function gruposDeMercaderia(lineas: LineaGrt[], tipo: TipoGrt, b2b: FiltroB2b | null, enPlan: ReadonlySet<string>): { grupo: string; lineas: number }[] {
  const cuenta = new Map<string, number>();
  for (const l of lineas) {
    if (l.subola === SUBOLA_CAL_PERF || !pasaTipoYModalidad(l, tipo, b2b) || esMarcaAwada(l.seller) || enPlan.has(claveLinea(l))) continue;
    cuenta.set(l.grupo, (cuenta.get(l.grupo) ?? 0) + 1);
  }
  return [...cuenta.entries()].map(([grupo, n]) => ({ grupo, lineas: n })).sort((a, b) => b.lineas - a.lineas || a.grupo.localeCompare(b.grupo));
}

/**
 * Filtro por grupo de mercadería: sin grupos elegidos pasan todas las líneas; con grupos elegidos pasan las de esos
 * grupos. Las líneas de CAL/PERF siempre pasan (ya se filtran con el selector Otros / CAL/PERF).
 */
export const pasaFiltroGrupos = (l: Pick<LineaGrt, "grupo" | "subola">, elegidos: ReadonlySet<string>): boolean =>
  elegidos.size === 0 || l.subola === SUBOLA_CAL_PERF || elegidos.has(l.grupo);

/**
 * Árbol grupo de clientes → tienda → líneas de UNA marca y UN tipo, sin las líneas que ya están en un plan. Grupos de
 * clientes en orden alfabético (SIN_GRUPO_CLIENTE al final), tiendas por nombre y, dentro de cada tienda, de lo más
 * viejo a lo más nuevo (las líneas sin fecha al final).
 */
export function armarArbol(lineas: LineaGrt[], tipo: TipoGrt, marcaId: string, enPlan: ReadonlySet<string>, b2b: FiltroB2b | null): NodoGrupoCliente[] {
  const grupos = new Map<string, Map<string, NodoTienda>>();
  for (const l of lineas) {
    if (l.marcaId !== marcaId || esMarcaAwada(l.seller) || !pasaTipoYModalidad(l, tipo, b2b) || enPlan.has(claveLinea(l))) continue;
    const tiendas = grupos.get(l.grupoCliente) ?? new Map<string, NodoTienda>();
    grupos.set(l.grupoCliente, tiendas);
    const nodo = tiendas.get(l.tienda) ?? { tienda: l.tienda, nombre: l.tiendaNombre, lineas: [], uniPend: 0 };
    tiendas.set(l.tienda, nodo);
    nodo.lineas.push(l);
    nodo.uniPend += l.uniPend;
  }
  const porFecha = (a: LineaGrt, b: LineaGrt) =>
    a.fecha === b.fecha ? a.pedido.localeCompare(b.pedido) || a.grupo.localeCompare(b.grupo) : a.fecha === null ? 1 : b.fecha === null ? -1 : a.fecha < b.fecha ? -1 : 1;

  return [...grupos.entries()]
    .map(([grupoCliente, tiendas]) => {
      const nodos = [...tiendas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
      for (const n of nodos) n.lineas.sort(porFecha);
      return {
        grupoCliente,
        tiendas: nodos,
        lineas: nodos.reduce((s, n) => s + n.lineas.length, 0),
        uniPend: nodos.reduce((s, n) => s + n.uniPend, 0),
      };
    })
    .sort((a, b) => (a.grupoCliente === SIN_GRUPO_CLIENTE ? 1 : b.grupoCliente === SIN_GRUPO_CLIENTE ? -1 : a.grupoCliente.localeCompare(b.grupoCliente)));
}

/** Resumen de un plan: tiendas, líneas, unidades y cuántas líneas y unidades tendrá cada subola (ola del WMS). */
export function resumenPlan(lineas: Pick<LineaGrt, "tienda" | "subola" | "uniPend">[]): {
  lineas: number;
  tiendas: number;
  unidades: number;
  subolas: { subola: string; lineas: number; unidades: number }[];
} {
  const subolas = new Map<string, { lineas: number; unidades: number }>();
  for (const l of lineas) {
    const s = subolas.get(l.subola) ?? { lineas: 0, unidades: 0 };
    s.lineas++;
    s.unidades += l.uniPend;
    subolas.set(l.subola, s);
  }
  return {
    lineas: lineas.length,
    tiendas: new Set(lineas.map((l) => l.tienda)).size,
    unidades: lineas.reduce((s, l) => s + l.uniPend, 0),
    subolas: [...subolas.entries()].map(([subola, v]) => ({ subola, ...v })).sort((a, b) => a.subola.localeCompare(b.subola)),
  };
}

// ---------------------------------------------------------------------------------------------
// Cierre de un plan contra la última lectura
// ---------------------------------------------------------------------------------------------

/** Una línea de la última lectura del WMS, tal como se guardó (la clave es claveLinea). */
export type LineaVigente = {
  tipoOrden: TipoGrt;
  uniPend: number;
  marcaId: string;
  /** Seller crudo del WMS (texto a mostrar). */
  seller: string;
  nombrePedido: string | null;
  /** Fecha de creación del pedido (YYYY-MM-DD), si se leyó. */
  fecha: string | null;
  /** "Es retira?" del WMS (B2B): true retira, false o null transporte. */
  retira: boolean | null;
};

/**
 * Una línea de un plan: la clave más la subola en la que se planifica y la fecha de creación del pedido (para
 * verificar el plan se lee el WMS solo desde la fecha del pedido más viejo; null si no se conoce).
 */
export type LineaPlan = ClaveLinea & { subola: string; fecha: string | null };

type PlanACerrar = Pick<CerrarPlanBody, "nombre" | "nombreCalPerf" | "unaSolaOla" | "tipo" | "esPes" | "retira" | "marcaId" | "lineas">;

/**
 * Cada línea del plan tiene que seguir pendiente en la última lectura y ser del tipo y de la marca del plan: así solo
 * se planifica lo que la pantalla muestra y nunca se mezclan marcas ni Reposición con B2B. En B2B además todo PES o
 * todo no PES, y todo Retira o todo Transporte. Si la lectura cambió desde que se armó la pantalla se rechaza y se pide
 * actualizar. Devuelve las líneas con su subola, las unidades pendientes y cuántas subolas (olas del WMS) va a tener.
 */
export function emparejarConLineasVigentes(
  plan: PlanACerrar,
  vigentes: ReadonlyMap<string, LineaVigente>
):
  | { ok: true; lineas: LineaPlan[]; unidades: number; cantidadSubolas: number; nombreCalPerf: string | null; seller: string }
  | { ok: false; error: string } {
  const p = plan;
  if (p.lineas.length === 0) return { ok: false, error: `El plan "${p.nombre}" no tiene líneas.` };
  // Seller de la marca del plan (para los mensajes): el de alguna de sus líneas que sí sea de esa marca.
  let sellerDelPlan: string | null = null;
  for (const l of p.lineas) {
    const v = vigentes.get(claveLinea(l));
    if (v && v.marcaId === p.marcaId) {
      sellerDelPlan = v.seller;
      break;
    }
  }

  let unidades = 0;
  const lineas: LineaPlan[] = [];
  for (const l of p.lineas) {
    const v = vigentes.get(claveLinea(l));
    if (!v) {
      return { ok: false, error: `El plan "${p.nombre}" tiene una línea (${l.pedido} · ${l.grupo}) que ya no figura pendiente. Actualizá la pantalla y volvé a armarlo.` };
    }
    if (v.tipoOrden !== p.tipo) {
      return { ok: false, error: `El plan "${p.nombre}" mezcla tipos: la línea ${l.pedido} · ${l.grupo} es ${v.tipoOrden} y el plan es ${p.tipo}.` };
    }
    if (v.marcaId !== p.marcaId) {
      return { ok: false, error: `El plan "${p.nombre}" mezcla marcas: la línea ${l.pedido} · ${l.grupo} es de ${v.seller} y el plan es de ${sellerDelPlan ?? "otra marca"}.` };
    }
    if (esMarcaAwada(v.seller)) {
      return { ok: false, error: "AWADA se planifica desde el modo AWADA (olas de a N unidades): no se mezcla con las otras marcas." };
    }
    // B2B: un plan es todo PES o todo no PES, y todo Retira o todo Transporte (sin dato de retira cuenta como Transporte).
    if (p.tipo === "B2B") {
      if (esPedidoPes(l.pedido) !== (p.esPes === true)) {
        return { ok: false, error: `El plan "${p.nombre}" mezcla pedidos PES con otros: la línea ${l.pedido} · ${l.grupo} ${esPedidoPes(l.pedido) ? "es PES" : "no es PES"} y el plan ${p.esPes ? "es PES" : "no es PES"}.` };
      }
      if ((v.retira === true) !== (p.retira === true)) {
        return { ok: false, error: `El plan "${p.nombre}" mezcla Retira con Transporte: la línea ${l.pedido} · ${l.grupo} ${v.retira === true ? "retira" : "va por transporte"} y el plan ${p.retira ? "retira" : "va por transporte"}.` };
      }
    }
    unidades += v.uniPend;
    lineas.push({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola: subolaDeLinea(l.grupo, v.nombrePedido), fecha: v.fecha });
  }
  const subolas = new Set(lineas.map((l) => l.subola));
  // El nombre de la ola de CAL/PERF solo vale si el plan la lleva y se manda una ola por grupo. Con "una sola ola" todo
  // el plan es una ola (cantidadSubolas = 1) y lleva el nombre del plan.
  return {
    ok: true,
    lineas,
    unidades,
    cantidadSubolas: p.unaSolaOla ? 1 : subolas.size,
    nombreCalPerf: subolas.has(SUBOLA_CAL_PERF) && !p.unaSolaOla ? p.nombreCalPerf : null,
    // Todas las líneas son de la misma marcaId: sellerDelPlan siempre quedó asignado.
    seller: sellerDelPlan ?? "",
  };
}
