// Planificar pedidos No Ecom (Pedidos por GR&T, Reposición y B2B): reglas puras de los planes y del árbol de la
// pantalla. Port de applogistica/dashboard-logistico/src/lib/planificarGrt.ts SIN lo de AWADA (F4) ni lo de pedidos
// en revisión (F2). Nada de acá toca la base ni el WMS: se puede usar en el navegador.
//
// Un plan es de UNA sola marca y UN solo tipo; se planifica en el WMS con CAL/PERF y el resto en olas separadas (o todo
// junto con "una sola ola"), ninguna de más de MAX_UNIDADES_POR_OLA unidades (las más grandes se parten en A, B…). Las
// líneas elegidas se pueden dividir en tandas de tiendas (por número), una por plan.

import {
  GRUPOS_BOLSAS,
  MAX_LARGO_NOMBRE_OLA,
  MAX_LINEAS_POR_PLAN,
  MAX_UNIDADES_POR_OLA,
  OLA_BOLSAS,
  OLA_RESTO,
  OLA_TODOS,
  SIN_GRUPO_CLIENTE,
  SUBOLA_CAL_PERF,
  type CerrarPlanBody,
  type ModoGrt,
  type TrozoAwada, type ClaveLinea, type LineaGrt, type TipoGrt } from "@/schemas/planificacion/grt";

import { armarOlasAwada, cantidadOlas, esMarcaAwada, resumenAwada, subolaAwada, verificarTrozos } from "./grtAwada";

/** Clave única de una línea del WMS (pedido + grupo + tienda). */
export const claveLinea = (l: { pedido: string; grupo: string; tienda: string }): string => `${l.pedido}\u0001${l.grupo}\u0001${l.tienda}`;

// ---------------------------------------------------------------------------------------------
// Grupos, pedidos y marcas
// ---------------------------------------------------------------------------------------------

/**
 * true para los insumos (vidriera, empaque, packaging y promoción): se planifican como Bolsas (ver grtBolsas.ts), nunca
 * mezclados con mercadería.
 */
export const esGrupoBolsas = (grupo: string | null | undefined): boolean => GRUPOS_BOLSAS.includes((grupo ?? "").trim().toUpperCase());

const GRUPO_CALZADO = "SHOES";
const GRUPO_ACCESORIOS = "ACCESORIOS";

// COS como palabra suelta ("CHK COS", "CHK-FRA-COS"); no cuenta dentro de otra palabra ("ARCOS").
const PALABRA_COS = /(^|[^A-Za-z0-9])COS([^A-Za-z0-9]|$)/i;

/** true si el nombre del pedido marca un pedido de cosmética (lleva COS como palabra). */
export const esPedidoCos = (nombrePedido: string | null | undefined): boolean => PALABRA_COS.test(nombrePedido ?? "");

/** true si el pedido es de tipo PES: el número empieza con PES y sigue una numeración (por ejemplo PES0000003253). */
export const esPedidoPes = (pedido: string | null | undefined): boolean => /^PES\d+$/i.test((pedido ?? "").trim());

/** true si el seller es AWADA: se planifica en su propio modo (F4, ver grtAwada.ts), nunca mezclado con otras marcas. */
export { esMarcaAwada };

/** En modo "awada" solo cuentan las líneas de AWADA; en "otras", todas menos AWADA. */
const esDelModo = (seller: string, modo: ModoGrt): boolean => esMarcaAwada(seller) === (modo === "awada");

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

/** Agrega la letra de una ola partida al nombre: "FRA 2 CHK 2" + "A" → "FRA 2 CHK 2A"; "MIE CHK" + "A" → "MIE CHK A". */
export function conLetra(nombre: string, letra: string): string {
  const base = nombre.slice(0, MAX_LARGO_NOMBRE_OLA - 2).trimEnd();
  return /\d$/.test(base) ? `${base}${letra}` : `${base} ${letra}`;
}

/** Terminación de las olas del modo Pickeados (pedido del usuario 22/12/2026, AWADA y otras marcas). */
export const SUFIJO_PICKEADOS = "PEND";

/** Nombre terminado en " PEND" (recortando la base para no pasar del largo máximo); igual si ya termina así. */
export function conPend(nombre: string): string {
  const n = nombre.trimEnd();
  if (n === "" || new RegExp(`(^|\\s)${SUFIJO_PICKEADOS}$`, "i").test(n)) return n;
  return `${n.slice(0, MAX_LARGO_NOMBRE_OLA - SUFIJO_PICKEADOS.length - 1).trimEnd()} ${SUFIJO_PICKEADOS}`;
}

/**
 * Nombre con el que se manda al WMS una ola del plan. Las de CAL/PERF pueden llevar su propio nombre; una ola partida
 * ("RESTO A", "CAL/PERF B") agrega su letra al nombre. En el modo Pickeados el nombre termina en " PEND".
 */
export function nombreDeOla(plan: { nombre: string; nombreCalPerf: string | null; pickeados?: boolean }, subola: string): string {
  const esCalPerf = subola === SUBOLA_CAL_PERF || subola.startsWith(`${SUBOLA_CAL_PERF} `);
  const base = esCalPerf && plan.nombreCalPerf ? plan.nombreCalPerf : plan.nombre;
  const letra = subola.match(/^(?:CAL\/PERF|RESTO|TODOS) ([A-Z])$/)?.[1];
  const nombre = letra ? conLetra(base, letra) : base;
  return plan.pickeados ? conPend(nombre) : nombre;
}

// ---------------------------------------------------------------------------------------------
// Olas de un plan y tandas de tiendas. Límite del WMS: ninguna ola pasa de MAX_UNIDADES_POR_OLA.
// ---------------------------------------------------------------------------------------------

/** Orden de tiendas por número ("998" antes que "1562"); los códigos no numéricos por texto. */
export const compararTiendas = (a: string, b: string): number => a.localeCompare(b, "es", { numeric: true });

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

type LineaConUnidades = { pedido: string; grupo: string; tienda: string; subola: string; uniPend: number };

/**
 * Olas del WMS de un plan. CAL/PERF y el resto van en olas separadas (con `unaSolaOla`, todo junto en TODOS). Las líneas
 * van por número de tienda y, si una ola pasa de `max` unidades, se parte en olas consecutivas sin cortar líneas:
 * "RESTO A", "RESTO B"… Una línea sola de más de `max` unidades o más de 26 partes es un error (no se puede mandar).
 */
export function olasDelPlan<L extends LineaConUnidades>(
  lineas: readonly L[],
  unaSolaOla: boolean,
  max: number = MAX_UNIDADES_POR_OLA,
): { ok: true; olas: { ola: string; lineas: L[]; unidades: number }[] } | { ok: false; error: string } {
  const porTipo = new Map<string, L[]>();
  for (const l of lineas) {
    const tipo = unaSolaOla ? OLA_TODOS : l.subola === SUBOLA_CAL_PERF ? SUBOLA_CAL_PERF : OLA_RESTO;
    const lista = porTipo.get(tipo) ?? [];
    lista.push(l);
    porTipo.set(tipo, lista);
  }
  const olas: { ola: string; lineas: L[]; unidades: number }[] = [];
  for (const [tipo, delTipo] of [...porTipo.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ordenadas = [...delTipo].sort(
      (a, b) => compararTiendas(a.tienda, b.tienda) || a.pedido.localeCompare(b.pedido) || a.grupo.localeCompare(b.grupo),
    );
    const grande = ordenadas.find((l) => l.uniPend > max);
    if (grande) {
      return { ok: false, error: `La línea ${grande.pedido} · ${grande.grupo} (tienda ${grande.tienda}) tiene ${grande.uniPend} u.: una ola del WMS lleva hasta ${max}.` };
    }
    const partes: { lineas: L[]; unidades: number }[] = [];
    let actual: { lineas: L[]; unidades: number } = { lineas: [], unidades: 0 };
    for (const l of ordenadas) {
      if (actual.lineas.length > 0 && actual.unidades + l.uniPend > max) {
        partes.push(actual);
        actual = { lineas: [], unidades: 0 };
      }
      actual.lineas.push(l);
      actual.unidades += l.uniPend;
    }
    if (actual.lineas.length > 0) partes.push(actual);
    if (partes.length > LETRAS.length) {
      return { ok: false, error: `La ola ${tipo} tendría ${partes.length} partes de hasta ${max} u.: dividí el plan en planes más chicos.` };
    }
    partes.forEach((p, i) => olas.push({ ola: partes.length === 1 ? tipo : `${tipo} ${LETRAS[i]}`, ...p }));
  }
  return { ok: true, olas };
}

/** Una tanda: tiendas consecutivas (por número) que se cierran como un plan. */
export interface Tanda<L> {
  /** 1, 2, 3… en orden de tienda. */
  numero: number;
  tiendas: string[];
  lineas: L[];
  /** Unidades de la ola de Resto (lo que se compara con el rango). */
  unidadesResto: number;
  unidadesCalPerf: number;
  /** Una sola tienda cuyo Resto pasa del máximo: se planifica en olas consecutivas dentro del mismo plan. */
  tiendaGrande: boolean;
  /** El Resto quedó por debajo del mínimo pedido. */
  bajoMinimo: boolean;
}

/**
 * Divide las líneas elegidas en tandas de tiendas: se agregan tiendas por número mientras el Resto de la tanda no pase
 * de `max`; la tienda que lo haría pasar abre la tanda siguiente. Una tienda nunca se reparte entre tandas: si su
 * Resto solo ya pasa de `max` va sola (y su Resto se parte en olas consecutivas). Una tanda tampoco pasa de
 * MAX_LINEAS_POR_PLAN líneas.
 */
export function dividirEnTandas<L extends LineaConUnidades>(lineas: readonly L[], rango: { min: number; max: number }): Tanda<L>[] {
  const porTienda = new Map<string, L[]>();
  for (const l of lineas) {
    const lista = porTienda.get(l.tienda) ?? [];
    lista.push(l);
    porTienda.set(l.tienda, lista);
  }
  const resto = (ls: readonly L[]) => ls.reduce((s, l) => s + (l.subola === SUBOLA_CAL_PERF ? 0 : l.uniPend), 0);
  const tandas: Tanda<L>[] = [];
  let actual: { tiendas: string[]; lineas: L[] } = { tiendas: [], lineas: [] };
  const cerrar = () => {
    if (actual.tiendas.length === 0) return;
    const unidadesResto = resto(actual.lineas);
    const total = actual.lineas.reduce((s, l) => s + l.uniPend, 0);
    tandas.push({
      numero: tandas.length + 1,
      tiendas: actual.tiendas,
      lineas: actual.lineas,
      unidadesResto,
      unidadesCalPerf: total - unidadesResto,
      tiendaGrande: actual.tiendas.length === 1 && unidadesResto > rango.max,
      bajoMinimo: unidadesResto < rango.min,
    });
    actual = { tiendas: [], lineas: [] };
  };
  for (const tienda of [...porTienda.keys()].sort(compararTiendas)) {
    const deLaTienda = porTienda.get(tienda) ?? [];
    const pasaResto = resto(actual.lineas) + resto(deLaTienda) > rango.max;
    const pasaLineas = actual.lineas.length + deLaTienda.length > MAX_LINEAS_POR_PLAN;
    if (pasaResto || pasaLineas) cerrar();
    actual.tiendas.push(tienda);
    actual.lineas.push(...deLaTienda);
    if (resto(deLaTienda) > rango.max) cerrar();
  }
  cerrar();
  return tandas;
}

/** Nombre del plan de una tanda: el nombre base con el número de tanda ("FRA 2 CHK" → "FRA 2 CHK 3") si hay más de una. */
export const nombreDeTanda = (base: string, numero: number, cantidad: number): string =>
  cantidad > 1 ? `${base.trim().slice(0, MAX_LARGO_NOMBRE_OLA - 3).trimEnd()} ${numero}` : base.trim();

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
export function marcasDisponibles(
  lineas: LineaGrt[],
  tipo: TipoGrt,
  b2b: FiltroB2b | null,
  modo: ModoGrt = "otras",
): { seller: string; marcaId: string; lineas: number }[] {
  const cuenta = new Map<string, { seller: string; marcaId: string; lineas: number }>();
  for (const l of lineas) {
    if (!pasaTipoYModalidad(l, tipo, b2b) || !esDelModo(l.seller, modo)) continue;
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
export function gruposDeMercaderia(
  lineas: LineaGrt[],
  tipo: TipoGrt,
  b2b: FiltroB2b | null,
  enPlan: ReadonlySet<string>,
  modo: ModoGrt = "otras",
): { grupo: string; lineas: number }[] {
  const cuenta = new Map<string, number>();
  for (const l of lineas) {
    if (l.subola === SUBOLA_CAL_PERF || !pasaTipoYModalidad(l, tipo, b2b) || !esDelModo(l.seller, modo) || enPlan.has(claveLinea(l))) continue;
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
export function armarArbol(
  lineas: LineaGrt[],
  tipo: TipoGrt,
  marcaId: string,
  enPlan: ReadonlySet<string>,
  b2b: FiltroB2b | null,
  modo: ModoGrt = "otras",
): NodoGrupoCliente[] {
  const grupos = new Map<string, Map<string, NodoTienda>>();
  for (const l of lineas) {
    if (l.marcaId !== marcaId || !esDelModo(l.seller, modo) || !pasaTipoYModalidad(l, tipo, b2b) || enPlan.has(claveLinea(l))) continue;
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
  /** Línea de un pedido pickeado (modo Pickeados, cualquier marca). */
  pickeado?: boolean;
};

/**
 * Una línea de un plan: la clave más la subola en la que se planifica y la fecha de creación del pedido (para
 * verificar el plan se lee el WMS solo desde la fecha del pedido más viejo; null si no se conoce).
 */
export type LineaPlan = ClaveLinea & { subola: string; fecha: string | null };

type PlanACerrar = Pick<CerrarPlanBody, "nombre" | "nombreCalPerf" | "unaSolaOla" | "tipo" | "esPes" | "retira" | "marcaId" | "lineas"> & {
  /** Modo Pickeados (cualquier marca); en AWADA también vale awada.pickeados. */
  pickeados?: boolean;
  /** Plan de Bolsas: un local, una sola ola, solo grupos de insumos (cualquier marca). */
  bolsas?: boolean;
  /** `pickeados` opcional: sin él es el modo actual (OD_PENDIENTE). */
  awada?: (Omit<NonNullable<CerrarPlanBody["awada"]>, "pickeados"> & { pickeados?: boolean }) | null;
};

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
  | {
      ok: true;
      lineas: LineaPlan[];
      unidades: number;
      cantidadSubolas: number;
      nombreCalPerf: string | null;
      seller: string;
      /** Solo AWADA: el reparto en olas (trozos) y el resumen por grupo con sus olas. */
      olas: TrozoAwada[] | null;
      subolas: { subola: string; lineas: number; unidades: number; olas?: number }[];
    }
  | { ok: false; error: string } {
  const p = plan;
  const pickeados = p.pickeados === true || p.awada?.pickeados === true;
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
  const base: (LineaPlan & { uniPend: number })[] = [];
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
    if (esGrupoBolsas(l.grupo) !== (p.bolsas === true)) {
      return {
        ok: false,
        error: p.bolsas
          ? `El plan "${p.nombre}" es de Bolsas y la línea ${l.pedido} · ${l.grupo} es de mercadería: no se mezclan.`
          : `La línea ${l.pedido} · ${l.grupo} es de insumos: planificala desde "Bolsas".`,
      };
    }
    if (p.bolsas && l.tienda !== p.lineas[0]?.tienda) {
      return { ok: false, error: `El plan "${p.nombre}" mezcla locales (${p.lineas[0]?.tienda} y ${l.tienda}): una ola de Bolsas es de un solo local.` };
    }
    if (!p.bolsas && esMarcaAwada(v.seller) !== (p.awada != null)) {
      return {
        ok: false,
        error: p.awada
          ? `El plan "${p.nombre}" es de AWADA y la línea ${l.pedido} · ${l.grupo} es de ${v.seller}: no se mezclan.`
          : "AWADA se planifica desde el modo AWADA (olas de a N unidades): no se mezcla con las otras marcas.",
      };
    }
    // Un plan es todo del modo actual (OD_PENDIENTE) o todo del modo Pickeados, en cualquier marca.
    if ((v.pickeado === true) !== pickeados) {
      return {
        ok: false,
        error: pickeados
          ? `El plan "${p.nombre}" es de pedidos pickeados y la línea ${l.pedido} · ${l.grupo} está pendiente: no se mezclan.`
          : `El plan "${p.nombre}" es de pedidos pendientes y la línea ${l.pedido} · ${l.grupo} ya está pickeada: planificala desde "Pickeados".`,
      };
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
    const subola = p.awada ? subolaAwada(l.grupo) : subolaDeLinea(l.grupo, v.nombrePedido);
    base.push({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola, fecha: v.fecha, uniPend: v.uniPend });
  }
  // Bolsas: el local entero en una sola ola, sin partir aunque pase de MAX_UNIDADES_POR_OLA.
  if (p.bolsas) {
    return {
      ok: true,
      lineas: base.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola: OLA_BOLSAS, fecha: l.fecha })),
      unidades,
      cantidadSubolas: 1,
      nombreCalPerf: null,
      seller: sellerDelPlan ?? "",
      olas: null,
      subolas: [{ subola: OLA_BOLSAS, lineas: base.length, unidades }],
    };
  }
  // AWADA: olas de a N unidades partiendo líneas. Los trozos tienen que sumar exactamente lo pendiente de cada línea.
  if (p.awada) {
    const a = armarOlasAwada(base, p.awada.unidadesPorOla, p.awada.unificar);
    if (!a.ok) return { ok: false, error: `El plan "${p.nombre}": ${a.error}` };
    const problema = verificarTrozos(a.trozos, new Map(base.map((l) => [claveLinea(l), l.uniPend])));
    if (problema) return { ok: false, error: `El plan "${p.nombre}": ${problema}` };
    const r = resumenAwada(a.trozos);
    return {
      ok: true,
      lineas: base.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola: l.subola, fecha: l.fecha })),
      unidades,
      cantidadSubolas: cantidadOlas(a.trozos),
      nombreCalPerf: null,
      seller: sellerDelPlan ?? "",
      olas: a.trozos,
      subolas: r.grupos.map((g) => ({ subola: g.subola, lineas: g.lineas, unidades: g.unidades, olas: g.olas })),
    };
  }
  // Cada línea queda con la ola del WMS en la que se planifica (CAL/PERF, RESTO o TODOS, partidas en A, B… para no
  // pasar de MAX_UNIDADES_POR_OLA): la ejecución manda una ola por valor distinto, en orden alfabético.
  const o = olasDelPlan(base, p.unaSolaOla);
  if (!o.ok) return { ok: false, error: `El plan "${p.nombre}": ${o.error}` };
  const lineas: LineaPlan[] = o.olas.flatMap((ola) =>
    ola.lineas.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola: ola.ola, fecha: l.fecha })),
  );
  const tieneCalPerf = o.olas.some((ola) => ola.ola.startsWith(SUBOLA_CAL_PERF));
  return {
    ok: true,
    lineas,
    unidades,
    cantidadSubolas: o.olas.length,
    nombreCalPerf: tieneCalPerf ? p.nombreCalPerf : null,
    olas: null,
    subolas: o.olas.map((ola) => ({ subola: ola.ola, lineas: ola.lineas.length, unidades: ola.unidades })),
    // Todas las líneas son de la misma marcaId: sellerDelPlan siempre quedó asignado.
    seller: sellerDelPlan ?? "",
  };
}
