// Planeamiento › Olas Ecom (F5): reglas PURAS (sin red ni base) para armar las olas de picking Ecom.
// Port de applogistica/dashboard-logistico/src/lib/olasEcom.ts, olasEcomSu.ts y olasEcomAwada.ts, y de los filtros
// `candidatos` / `candidatosSu` / `candidatosAwada` de wms-reportes/simular-olas-ecom.js.
//
// Decisión del usuario (18/12/2026): SOLO FIFO. No se portan pisos, stock ni líneas: en el Panel están apagados y
// todos los pedidos caen "a confirmar" (cola de 4 pisos), así que las olas Multi salen en FIFO estricto por fecha y
// hora, día por día, con las mismas reglas de tamaño. `armarOlasMulti` es exactamente ese caso del Panel.

import {
  DATOS_COURIER,
  ESTADO_PENDIENTE,
  ETIQUETA_TIPO_OLA,
  MAX_PEDIDOS_POR_OLA,
  SECTOR_AWADA,
  SECTOR_ECOM,
  SELLER_AWADA,
  UNIDADES_AWADA,
  UNIDADES_MULTI,
  UNIDADES_SU,
  type CourierEcom,
  type FiltroOlasEcom,
  type OlaPropuesta,
  type TipoOlaEcom,
} from "@/schemas/planificacion/olasEcom";

/* ---------------- Pedidos ---------------- */

/** Pedido Ecom pendiente (un paquete del WMS). */
export type PedidoEcom = {
  paqueteId: number;
  unidades: number;
  /** "dd/mm/yyyy hh:mm:ss" tal como viene del WMS (sin espacios de más). */
  creado: string;
  /** YYYY-MM-DD */
  dia: string;
  /** Fecha y hora en ms UTC SOLO para comparar (no es un instante real). */
  ms: number;
};

export type GrupoEcom = "normal" | "sameday";
export type PedidosDeGrupo = { multi: PedidoEcom[]; su: PedidoEcom[]; awada: PedidoEcom[] };
export type ClasificacionEcom = { porGrupo: Record<GrupoEcom, PedidosDeGrupo>; descartados: number };

const REGEX_CREACION = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}):(\d{2}))?$/;
const REGEX_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "27/10/2026 10:45:13" → día y ms para ordenar. Fechas que no existen en el calendario (31/02, 25:00…) dan null. */
export function parsearCreacion(texto: unknown): { dia: string; ms: number } | null {
  if (typeof texto !== "string") return null;
  const m = REGEX_CREACION.exec(texto.trim());
  if (!m) return null;
  const [d, mes, a, hh = "00", mm = "00", ss = "00"] = m.slice(1);
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
  const ms = Date.UTC(Number(a), Number(mes) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  const f = new Date(ms);
  if (f.getUTCFullYear() !== Number(a) || f.getUTCMonth() !== Number(mes) - 1 || f.getUTCDate() !== Number(d)) return null;
  return { dia: `${a}-${mes}-${d}`, ms };
}

/**
 * Una fila de `pedido/find_by` como pedido; null si el paquete, la fecha de creación o las unidades son ilegibles
 * (no se adivina). No filtra: eso lo hace `clasificarFilas`.
 */
export function aPedidoEcom(fila: Record<string, unknown>): PedidoEcom | null {
  const paqueteId = typeof fila.paquete_id === "string" && fila.paquete_id.trim() === "" ? NaN : Number(fila.paquete_id);
  if (!Number.isSafeInteger(paqueteId) || paqueteId <= 0) return null;
  const unidades = typeof fila.unidades === "string" && fila.unidades.trim() === "" ? NaN : Number(fila.unidades);
  if (!Number.isSafeInteger(unidades) || unidades < 1) return null;
  const creado = typeof fila.fecha_creacion_str === "string" ? fila.fecha_creacion_str.trim() : "";
  const creacion = parsearCreacion(creado);
  if (!creacion) return null;
  return { paqueteId, unidades, creado, dia: creacion.dia, ms: creacion.ms };
}

/** Same day (Flex en Meli): es_sameday = 1. En Intralog normal viene null y en Meli normal 0. */
export const esSameday = (fila: Record<string, unknown>): boolean => Number(fila.es_sameday) === 1;

/**
 * Tipo de ola al que va una fila ya filtrada por canal / ECOM / OD_PENDIENTE (o null si a ninguno). Mismos filtros que
 * el Panel:
 *  - awada (`candidatosAwada`): razon_social AWADA, sector N3_ALMACEN, unidades enteras ≥ 1.
 *  - su (`candidatosSu`): sin AWADA, sector N2_ALMACEN, exactamente 1 unidad.
 *  - multi (`candidatos`): sin AWADA, sector N2_ALMACEN, más de 1 unidad y mod_ecom distinto de "SU".
 */
function tipoDeFila(fila: Record<string, unknown>): TipoOlaEcom | null {
  const seller = String(fila.razon_social || "").trim().toUpperCase();
  const unidades = Number(fila.unidades);
  if (seller === SELLER_AWADA) {
    return fila.sector === SECTOR_AWADA && Number.isInteger(unidades) && unidades >= 1 ? "awada" : null;
  }
  if (fila.sector !== SECTOR_ECOM) return null;
  if (unidades === 1) return "su";
  const esUnaUnidad = fila.mod_ecom === "SU" || !(unidades > 1);
  return esUnaUnidad ? null : "multi";
}

const porFifo = (a: PedidoEcom, b: PedidoEcom) => a.ms - b.ms || a.paqueteId - b.paqueteId;
const vacio = (): PedidosDeGrupo => ({ multi: [], su: [], awada: [] });

/**
 * Clasifica las filas de `pedido/find_by` de un courier en normal / same day × multi / su / awada, con los filtros del
 * Panel (canal del courier, ECOM, OD_PENDIENTE, AWADA por razon_social, sector, unidades, `Number(es_sameday) === 1`).
 * Un paquete repetido cuenta una sola vez (la primera fila que pasa los filtros). Cada lista sale en FIFO estricto
 * (fecha-hora y, a igualdad, paquete). `descartados` = filas que pasaban los filtros pero con paquete, fecha o
 * unidades ilegibles.
 */
export function clasificarFilas(filas: readonly Record<string, unknown>[], courier: CourierEcom): ClasificacionEcom {
  const canal = DATOS_COURIER[courier].canal;
  const porGrupo: Record<GrupoEcom, PedidosDeGrupo> = { normal: vacio(), sameday: vacio() };
  const vistos = new Set<string>();
  let descartados = 0;
  for (const f of filas) {
    if (String(f.canal) !== canal || f.tipo_orden !== "ECOM" || f.estado_pedido !== ESTADO_PENDIENTE) continue;
    const tipo = tipoDeFila(f);
    if (!tipo) continue;
    const clave = String(f.paquete_id);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const p = aPedidoEcom(f);
    if (!p) {
      descartados++;
      continue;
    }
    porGrupo[esSameday(f) ? "sameday" : "normal"][tipo].push(p);
  }
  for (const g of Object.values(porGrupo)) for (const lista of Object.values(g)) lista.sort(porFifo);
  return { porGrupo, descartados };
}

/* ---------------- Tandas ---------------- */

export type OpcionesTanda = { maxPedidos: number; maxUnidades: number };
export type Tanda<T> = { pedidos: T[]; unidades: number; motivo: string };

/**
 * Corta la lista (ya ordenada) en tandas de `maxPedidos` pedidos o `maxUnidades` unidades con tope estricto: un
 * pedido con `maxUnidades` o más va solo (`pedido-grande`, sin cortar la tanda en curso); si agregar un pedido pasa
 * el tope se cierra antes (`tope-unidades`); se cierra al llegar a `maxPedidos` (`pedidos`) o justo al tope
 * (`unidades`). Lo que queda a medias es la incompleta. Las completas salen en el orden de su primer pedido.
 */
export function armarTandas<T extends { unidades: number }>(
  items: readonly T[],
  { maxPedidos, maxUnidades }: OpcionesTanda,
): { completas: Tanda<T>[]; incompleta: Tanda<T> | null } {
  const completas: { tanda: Tanda<T>; primero: number }[] = [];
  let actual: Tanda<T> = { pedidos: [], unidades: 0, motivo: "" };
  let primeroActual = 0;
  const cerrar = (motivo: string) => {
    if (actual.pedidos.length) completas.push({ tanda: { ...actual, motivo }, primero: primeroActual });
    actual = { pedidos: [], unidades: 0, motivo: "" };
  };
  items.forEach((item, i) => {
    if (item.unidades >= maxUnidades) {
      completas.push({ tanda: { pedidos: [item], unidades: item.unidades, motivo: "pedido-grande" }, primero: i });
      return;
    }
    if (actual.pedidos.length && actual.unidades + item.unidades > maxUnidades) cerrar("tope-unidades");
    if (!actual.pedidos.length) primeroActual = i;
    actual.pedidos.push(item);
    actual.unidades += item.unidades;
    if (actual.pedidos.length >= maxPedidos) cerrar("pedidos");
    else if (actual.unidades >= maxUnidades) cerrar("unidades");
  });
  completas.sort((a, b) => a.primero - b.primero);
  return { completas: completas.map((c) => c.tanda), incompleta: actual.pedidos.length ? actual : null };
}

/* ---------------- Olas ---------------- */

/** Ola armada (antes de ponerle nombre). */
export type OlaArmada = {
  /** Día del pedido más viejo. */
  dia: string;
  motivo: string;
  pedidos: PedidoEcom[];
  unidades: number;
  /** Pedidos SU agregados como relleno (solo Multi con incluirSu). */
  pedidosSu: number;
};
export type OlasArmadas = { olas: OlaArmada[]; sobrantes: PedidoEcom[] };

const sumar = (pedidos: readonly PedidoEcom[]) => pedidos.reduce((s, p) => s + p.unidades, 0);

function armarOla(pedidos: PedidoEcom[], motivo: string, idsSu?: ReadonlySet<number>): OlaArmada {
  return {
    dia: pedidos.reduce((min, p) => (p.dia < min ? p.dia : min), pedidos[0]?.dia ?? ""),
    motivo,
    pedidos,
    unidades: sumar(pedidos),
    pedidosSu: idsSu ? pedidos.filter((p) => idsSu.has(p.paqueteId)).length : 0,
  };
}

/** Completa con SU (1 unidad, los más viejos primero) hasta el tope de pedidos y de unidades. Saca de `cola` los que usa. */
function rellenarConSu(pedidos: PedidoEcom[], cola: PedidoEcom[], { maxPedidos, maxUnidades }: OpcionesTanda): PedidoEcom[] {
  const salida = [...pedidos];
  let unidades = sumar(salida);
  while (cola.length && salida.length < maxPedidos && unidades < maxUnidades) {
    const su = cola.shift();
    if (!su) break;
    salida.push(su);
    unidades += su.unidades;
  }
  return salida;
}

/**
 * Multi (2+ u.): FIFO estricto día por día, del más viejo al más nuevo; lo que no completa una ola pasa al día
 * siguiente (`arrastre`). Es el `armarOlas` del Panel con todos los pedidos "a confirmar" (cola de 4 pisos), en el que
 * la "mezcla" de sobrantes no puede armar nada nuevo (la incompleta vuelve a salir incompleta), así que no se repite.
 *
 * Con `incluirSu` cada ola se completa con los SU más viejos hasta 10 pedidos / el tope; los SU nunca arman una ola
 * solos. Si lo que sobró al final se completa con SU pasa a ser ola (`relleno-su`); si no alcanza y no se pidió la
 * incompleta, no se gastan SU. Con `incompleta` lo que sobró se arma igual como última ola (`incompleta`).
 */
export function armarOlasMulti(
  pedidos: readonly PedidoEcom[],
  su: readonly PedidoEcom[],
  { unidades, incluirSu, incompleta }: { unidades: number; incluirSu: boolean; incompleta: boolean },
): OlasArmadas {
  const opciones: OpcionesTanda = { maxPedidos: MAX_PEDIDOS_POR_OLA, maxUnidades: unidades };
  const porDia = new Map<string, PedidoEcom[]>();
  for (const p of pedidos) {
    const lista = porDia.get(p.dia);
    if (lista) lista.push(p);
    else porDia.set(p.dia, [p]);
  }
  let bases: { pedidos: PedidoEcom[]; motivo: string }[] = [];
  let arrastre: PedidoEcom[] = [];
  for (const dia of [...porDia.keys()].sort()) {
    const pool = [...arrastre, ...(porDia.get(dia) ?? [])].sort(porFifo);
    const { completas, incompleta: resto } = armarTandas(pool, opciones);
    bases.push(...completas.map((t) => ({ pedidos: t.pedidos, motivo: t.motivo })));
    arrastre = resto ? resto.pedidos : [];
  }

  const cola = incluirSu ? [...su].sort(porFifo) : [];
  const idsSu = new Set(cola.map((p) => p.paqueteId));
  if (cola.length) {
    bases = bases.map((b) => ({ ...b, pedidos: rellenarConSu(b.pedidos, cola, opciones) }));
    if (arrastre.length) {
      // Si los SU no alcanzan para completar lo que sobró, no se gastan: quedan para otra ola.
      const prueba = [...cola];
      const completados = rellenarConSu(arrastre, prueba, opciones);
      const llena = completados.length >= opciones.maxPedidos || sumar(completados) >= opciones.maxUnidades;
      if (llena || incompleta) {
        cola.splice(0, cola.length - prueba.length);
        bases.push({ pedidos: completados, motivo: llena ? "relleno-su" : "incompleta" });
        arrastre = [];
      }
    }
  }
  if (incompleta && arrastre.length) {
    bases.push({ pedidos: arrastre, motivo: "incompleta" });
    arrastre = [];
  }
  return { olas: bases.map((b) => armarOla(b.pedidos, b.motivo, idsSu)), sobrantes: arrastre };
}

/** SU (1 u.): FIFO estricto; cada ola toma los `unidades` pedidos más viejos. La última a medias es sobrante salvo `incompleta`. */
export function armarOlasSu(su: readonly PedidoEcom[], { unidades, incompleta }: { unidades: number; incompleta: boolean }): OlasArmadas {
  const tope = Math.max(1, Math.floor(unidades));
  const ordenados = [...su].sort(porFifo);
  const olas: OlaArmada[] = [];
  let sobrantes: PedidoEcom[] = [];
  for (let i = 0; i < ordenados.length; i += tope) {
    const grupo = ordenados.slice(i, i + tope);
    const esIncompleta = grupo.length < tope;
    if (esIncompleta && !incompleta) {
      sobrantes = grupo;
      break;
    }
    olas.push(armarOla(grupo, esIncompleta ? "incompleta" : "unidades"));
  }
  return { olas, sobrantes };
}

/**
 * AWADA: FIFO estricto, hasta 10 pedidos y `unidades` unidades con tope estricto (un pedido nunca se parte). Si la ola
 * ya tiene pedidos y el siguiente la pasaría del tope, se cierra antes; se cierra al llegar a 10 pedidos o al tope. Un
 * pedido que solo ya llega al tope va solo. La última a medias es sobrante salvo `incompleta`.
 */
export function armarOlasAwada(awada: readonly PedidoEcom[], { unidades, incompleta }: { unidades: number; incompleta: boolean }): OlasArmadas {
  const tope = Math.max(1, Math.floor(unidades));
  const ordenados = [...awada].sort(porFifo);
  const olas: OlaArmada[] = [];
  let actual: PedidoEcom[] = [];
  let suma = 0;
  const cerrar = (motivo: string) => {
    if (actual.length === 0) return;
    olas.push(armarOla(actual, motivo));
    actual = [];
    suma = 0;
  };
  for (const p of ordenados) {
    if (actual.length > 0 && suma + p.unidades > tope) cerrar("tope-unidades");
    actual.push(p);
    suma += p.unidades;
    if (actual.length >= MAX_PEDIDOS_POR_OLA) cerrar("pedidos");
    else if (suma >= tope) cerrar(actual.length === 1 && p.unidades >= tope ? "pedido-grande" : "unidades");
  }
  let sobrantes: PedidoEcom[] = [];
  if (actual.length > 0) {
    if (incompleta) cerrar("incompleta");
    else sobrantes = actual;
  }
  return { olas, sobrantes };
}

/* ---------------- Nombre ---------------- */

/**
 * Nombre sugerido de la ola (día = el del pedido más viejo, dd/mm):
 * `INTRA 28/10`, `INTRA SD 28/10`, `MELI FLEX 28/10`; SU: `INTRA SU 28/10`, `MELI SU FLEX 28/10`;
 * AWADA: `AW INTRA 07/12`, `AW MELI FLEX 07/12`.
 */
export function nombreOla(courier: CourierEcom, sameday: boolean, tipo: TipoOlaEcom, dia: string): string {
  const m = REGEX_DIA.exec(dia);
  if (!m) throw new Error(`Día inválido para el nombre de la ola: ${dia}`);
  const c = DATOS_COURIER[courier];
  const base = `${c.prefijo}${tipo === "su" ? " SU" : ""}${sameday ? ` ${c.sameday}` : ""} ${m[3]}/${m[2]}`;
  return tipo === "awada" ? `AW ${base}` : base;
}

/* ---------------- Propuesta ---------------- */

/** Filtro con datos fuera de rango (las rutas lo devuelven como 400). */
export class ErrorFiltroOlas extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorFiltroOlas";
  }
}

const RANGO_UNIDADES: Record<TipoOlaEcom, { defecto: number; min: number; max: number }> = {
  multi: UNIDADES_MULTI,
  su: UNIDADES_SU,
  awada: UNIDADES_AWADA,
};

/** Tope de unidades del filtro: el defecto del tipo si falta; fuera de rango → ErrorFiltroOlas. */
export function unidadesDe(filtro: Pick<FiltroOlasEcom, "tipo" | "unidades">): number {
  const r = RANGO_UNIDADES[filtro.tipo];
  if (filtro.unidades === undefined) return r.defecto;
  if (!Number.isInteger(filtro.unidades) || filtro.unidades < r.min || filtro.unidades > r.max) {
    throw new ErrorFiltroOlas(`Las unidades por ola de ${ETIQUETA_TIPO_OLA[filtro.tipo]} van de ${r.min} a ${r.max}.`);
  }
  return filtro.unidades;
}

/** "dd/mm/yyyy hh:mm:ss" → "dd/mm/yyyy hh:mm" (sin segundos). */
const sinSegundos = (creado: string) => creado.slice(0, 16);

function aOlaPropuesta(o: OlaArmada, filtro: Pick<FiltroOlasEcom, "courier" | "sameday" | "tipo">): OlaPropuesta {
  let primero = o.pedidos[0];
  let ultimo = o.pedidos[0];
  for (const p of o.pedidos) {
    if (primero && p.ms < primero.ms) primero = p;
    if (ultimo && p.ms > ultimo.ms) ultimo = p;
  }
  return {
    nombre: nombreOla(filtro.courier, filtro.sameday, filtro.tipo, o.dia),
    dia: o.dia,
    motivo: o.motivo,
    pedidos: o.pedidos.length,
    unidades: o.unidades,
    pedidosSu: o.pedidosSu,
    desde: primero ? sinSegundos(primero.creado) : "",
    hasta: ultimo ? sinSegundos(ultimo.creado) : "",
    paqueteIds: o.pedidos.map((p) => p.paqueteId),
  };
}

/**
 * Propuesta de olas del filtro con los pedidos ya clasificados. `incluirSu` solo aplica a Multi. `sobrantes` son los
 * candidatos del tipo que no entraron en ninguna ola (los SU de relleno que no se usaron no cuentan).
 */
export function proponerOlas(
  grupos: Record<GrupoEcom, PedidosDeGrupo>,
  filtro: FiltroOlasEcom,
): { olas: OlaPropuesta[]; sobrantes: { pedidos: number; unidades: number }; unidades: number; incluirSu: boolean } {
  const unidades = unidadesDe(filtro);
  const g = grupos[filtro.sameday ? "sameday" : "normal"];
  const incluirSu = filtro.tipo === "multi" && filtro.incluirSu;
  const r =
    filtro.tipo === "multi"
      ? armarOlasMulti(g.multi, g.su, { unidades, incluirSu, incompleta: filtro.incompleta })
      : filtro.tipo === "su"
        ? armarOlasSu(g.su, { unidades, incompleta: filtro.incompleta })
        : armarOlasAwada(g.awada, { unidades, incompleta: filtro.incompleta });
  return {
    olas: r.olas.map((o) => aOlaPropuesta(o, filtro)),
    sobrantes: { pedidos: r.sobrantes.length, unidades: sumar(r.sobrantes) },
    unidades,
    incluirSu,
  };
}

const claveDeIds = (ids: readonly number[]) => [...ids].sort((a, b) => a - b).join(",");

/**
 * Cada ola pedida tiene que ser una de las que arma hoy la propuesta (mismo conjunto exacto de paquetes; el nombre
 * puede cambiar). Devuelve las propuestas emparejadas en el orden pedido con el nombre pedido, o los nombres de las
 * pedidas que no coinciden con ninguna.
 */
export function mismasOlas<O extends { paqueteIds: number[] }>(
  pedidas: readonly { nombre: string; paqueteIds: readonly number[] }[],
  propuesta: readonly O[],
): { ok: true; olas: (O & { nombre: string })[] } | { ok: false; noCoinciden: string[] } {
  const porClave = new Map(propuesta.map((o) => [claveDeIds(o.paqueteIds), o] as const));
  const usadas = new Set<O>();
  const olas: (O & { nombre: string })[] = [];
  const noCoinciden: string[] = [];
  for (const p of pedidas) {
    const o = porClave.get(claveDeIds(p.paqueteIds));
    if (!o || usadas.has(o)) {
      noCoinciden.push(p.nombre);
      continue;
    }
    usadas.add(o);
    olas.push({ ...o, nombre: p.nombre.trim() });
  }
  return noCoinciden.length > 0 ? { ok: false, noCoinciden } : { ok: true, olas };
}
