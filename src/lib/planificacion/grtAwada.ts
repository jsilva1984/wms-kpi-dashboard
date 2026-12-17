// Planificar pedidos No Ecom, modo AWADA (F4): las olas se arman por grupo (subola) o unificadas, de a N unidades,
// PARTIENDO líneas entre olas. Port de applogistica/dashboard-logistico/src/lib/planificarGrtAwada.ts (validado en
// producción), con el tope de unidades por ola bajado al límite del WMS (MAX_UNIDADES_POR_OLA). Reglas puras: no tocan
// la base ni el WMS.

import {
  MARCA_AWADA,
  MAX_UNIDADES_POR_OLA,
  SIN_GRUPO_CLIENTE,
  SUBOLA_ACC_NEW,
  SUBOLA_UNIFICADA,
  type TrozoAwada,
} from "@/schemas/planificacion/grt";

/** true si el seller es AWADA. */
export const esMarcaAwada = (seller: string | null | undefined): boolean => (seller ?? "").trim().toUpperCase() === MARCA_AWADA;

const GRUPOS_ACC_NEW: readonly string[] = ["ACCESORIOS", "PERFUMES", "PERFUME", "DECO"];

/** Subola de una línea de AWADA: ACC NEW para accesorios, perfumes y deco; si no, su grupo (calzado incluido, sin CAL/PERF). */
export function subolaAwada(grupo: string): string {
  return GRUPOS_ACC_NEW.includes(grupo.trim().toUpperCase()) ? SUBOLA_ACC_NEW : grupo.trim();
}

export interface LineaParaOlas {
  pedido: string;
  grupo: string;
  tienda: string;
  subola: string;
  fecha: string | null;
  uniPend: number;
}

export const unidadesPorOlaValidas = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= MAX_UNIDADES_POR_OLA;

// FIFO: pedido más viejo primero (sin fecha al final), después pedido; grupo y tienda desempatan para que el resultado
// no dependa del orden en que llegan las líneas.
const porFifo = (a: LineaParaOlas, b: LineaParaOlas) => {
  if (a.fecha !== b.fecha) return a.fecha === null ? 1 : b.fecha === null ? -1 : a.fecha < b.fecha ? -1 : 1;
  return a.pedido.localeCompare(b.pedido) || a.grupo.localeCompare(b.grupo) || a.tienda.localeCompare(b.tienda);
};

/**
 * Arma los trozos de un plan: por subola (o todo en TODOS LOS GRUPOS si `unificar`), recorre las líneas en orden FIFO y
 * llena cada ola hasta `unidadesPorOla`, partiendo líneas. Las olas de una subola son ceil(unidades / N); solo la última
 * puede quedar corta. En unificado se ordena por subola y después FIFO (los grupos quedan lo más contiguos posible).
 */
export function armarOlasAwada(
  lineas: readonly LineaParaOlas[],
  unidadesPorOla: number,
  unificar = false,
): { ok: true; trozos: TrozoAwada[] } | { ok: false; error: string } {
  if (!unidadesPorOlaValidas(unidadesPorOla)) return { ok: false, error: `Las unidades por ola deben ser un entero de 1 a ${MAX_UNIDADES_POR_OLA}.` };
  if (lineas.some((l) => !Number.isSafeInteger(l.uniPend) || l.uniPend < 1)) return { ok: false, error: "Hay una línea sin unidades pendientes." };
  const clave = (l: LineaParaOlas) => (unificar ? SUBOLA_UNIFICADA : l.subola);
  const ordenadas = unificar ? [...lineas].sort((a, b) => a.subola.localeCompare(b.subola) || porFifo(a, b)) : [...lineas];
  const porSubola = new Map<string, LineaParaOlas[]>();
  for (const l of ordenadas) {
    const lista = porSubola.get(clave(l)) ?? [];
    lista.push(l);
    porSubola.set(clave(l), lista);
  }
  const trozos: TrozoAwada[] = [];
  for (const [subola, ls] of [...porSubola.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    let ola = 1;
    let lleno = 0;
    for (const l of unificar ? ls : [...ls].sort(porFifo)) {
      let resto = l.uniPend;
      while (resto > 0) {
        const unidades = Math.min(resto, unidadesPorOla - lleno);
        trozos.push({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola, ola, unidades });
        resto -= unidades;
        lleno += unidades;
        if (lleno === unidadesPorOla) {
          ola++;
          lleno = 0;
        }
      }
    }
  }
  return { ok: true, trozos };
}

export const claveTrozo = (t: { pedido: string; grupo: string; tienda: string }): string => `${t.pedido}\u0001${t.grupo}\u0001${t.tienda}`;

/** Total de unidades de los trozos de cada línea, por clave. */
export function unidadesPorLinea(trozos: readonly Pick<TrozoAwada, "pedido" | "grupo" | "tienda" | "unidades">[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of trozos) m.set(claveTrozo(t), (m.get(claveTrozo(t)) ?? 0) + t.unidades);
  return m;
}

/** Cantidad de olas (distintas subola + ola) de un conjunto de trozos. */
export const cantidadOlas = (trozos: readonly Pick<TrozoAwada, "subola" | "ola">[]): number =>
  new Set(trozos.map((t) => `${t.subola}\u0001${t.ola}`)).size;

/**
 * Los trozos tienen que sumar exactamente las unidades pendientes vigentes de cada línea: ni una línea de más ni de
 * menos, ni unidades que sobren o falten. Devuelve el primer problema o null si todo coincide.
 */
export function verificarTrozos(trozos: readonly TrozoAwada[], vigentes: ReadonlyMap<string, number>): string | null {
  const sumas = unidadesPorLinea(trozos);
  const nombre = (clave: string) => clave.split("\u0001").slice(0, 2).join(" · ");
  for (const [clave, suma] of sumas) {
    const pend = vigentes.get(clave);
    if (pend === undefined) return `La línea ${nombre(clave)} ya no figura pendiente.`;
    if (pend !== suma) return `La línea ${nombre(clave)} tiene ${pend} u. pendientes y el plan reparte ${suma}.`;
  }
  for (const clave of vigentes.keys()) if (!sumas.has(clave)) return `La línea ${nombre(clave)} no tiene trozos en el plan.`;
  return null;
}

export interface ResumenGrupoAwada {
  subola: string;
  lineas: number;
  unidades: number;
  olas: number;
  /** Unidades de la última ola del grupo (la única que puede quedar corta). */
  unidadesUltima: number;
  /** Líneas del grupo repartidas en más de una ola. */
  partidas: number;
}

/** Tabla por grupo del plan (líneas, unidades, olas, unidades de la última, líneas partidas) y los totales. */
export function resumenAwada(trozos: readonly TrozoAwada[]): {
  grupos: ResumenGrupoAwada[];
  olas: number;
  partidas: number;
  unidades: number;
  lineas: number;
} {
  const grupos = new Map<string, TrozoAwada[]>();
  for (const t of trozos) {
    const lista = grupos.get(t.subola) ?? [];
    lista.push(t);
    grupos.set(t.subola, lista);
  }
  const filas = [...grupos.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([subola, ts]) => {
      const porLinea = new Map<string, number>();
      for (const t of ts) porLinea.set(claveTrozo(t), (porLinea.get(claveTrozo(t)) ?? 0) + 1);
      const ultima = Math.max(...ts.map((t) => t.ola));
      return {
        subola,
        lineas: porLinea.size,
        unidades: ts.reduce((s, t) => s + t.unidades, 0),
        olas: ultima,
        unidadesUltima: ts.filter((t) => t.ola === ultima).reduce((s, t) => s + t.unidades, 0),
        partidas: [...porLinea.values()].filter((n) => n > 1).length,
      };
    });
  return {
    grupos: filas,
    olas: filas.reduce((s, g) => s + g.olas, 0),
    partidas: filas.reduce((s, g) => s + g.partidas, 0),
    unidades: filas.reduce((s, g) => s + g.unidades, 0),
    lineas: filas.reduce((s, g) => s + g.lineas, 0),
  };
}

const sinAcentos = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Nombre por defecto de las olas de AWADA: "AW <DÍA> PRO" según el grupo de clientes ("Martes Propios" → "AW MARTES PRO",
 * "Viernes Propios 2" → "AW VIERNES 2 PRO"). "PRO" solo si todos los grupos son Propios ("Franquicias 3" →
 * "AW FRANQUICIAS 3"). Varios grupos van unidos con "+" en orden alfabético.
 */
export function nombreSugeridoAwada(gruposCliente: readonly string[]): string {
  const cores: string[] = [];
  let todosPropios = gruposCliente.length > 0;
  for (const g of gruposCliente) {
    const txt = g === SIN_GRUPO_CLIENTE ? "SIN GRUPO" : sinAcentos(g).trim().toUpperCase().replace(/\s+/g, " ");
    const propio = /\bPROPIOS?\b/.test(txt);
    if (!propio) todosPropios = false;
    const core = txt.replace(/\bPROPIOS?\b/, "").replace(/\s+/g, " ").trim() || "S/G";
    if (!cores.includes(core)) cores.push(core);
  }
  if (cores.length === 0) cores.push("S/G");
  return `AW ${cores.sort().join("+")}${todosPropios ? " PRO" : ""}`;
}
