// Planificar pedidos No Ecom, modo AWADA (F4): ejecución de un plan de olas de a N unidades con líneas partidas.
// Port de ejecutarOlasAwada / estadoDeTrozos / problemaDePlanAwada de applogistica/wms-reportes/planificar-grt.js (el
// Agente del Panel, validado en producción). Igual que grtEjecucion.ts: sin red ni base, todo lo que toca el WMS entra
// por las dependencias (así se prueba con un WMS falso).
//
// ESCRITURA: el único punto que escribe en el WMS es deps.enviar (mismo formulario que los planes normales).
//
// Diferencias con el Panel (las únicas):
//  - El estado inicial lo lee esta función (el Panel lo recibía hecho).
//  - El sector es una lista de ids (`sectorIds`); vacía = el plan no trae sector.
//  - estadoDeTrozos descuenta bien las unidades sin surtir: hecho = total − (pendiente − sinSurtir). El Panel restaba
//    sinSurtir (signo invertido): tras un faltante de stock en una ola, las olas siguientes de esa línea quedaban
//    "medias" y no se enviaban.
//  - El progreso (sin surtir, líneas con falla, olas enviadas, fallas, detalle, avisos) entra y sale
//    (opciones.progreso / resultado.progreso) para que el tramo siguiente lo siga teniendo.
//  - Un plan NUNCA se corta a la mitad (pedido del usuario): ni por fallas seguidas ni por no poder verificar una ola.
//    Lo único que no se manda son las olas siguientes de una línea cuya ola anterior falló (no se sabe cuánto de esa
//    línea quedó planificado); las olas de las demás líneas siguen.
//  - Una ADVERTENCIA de solo "no hay stock en el sector indicado" (sin PLAN GENERADO) es "sin stock", no una falla: lo
//    que no se surtió queda pendiente y las olas siguientes de la línea se envían igual.
//  - TIEMPO POR TRAMO: una llamada corre como mucho `limiteMs` (medido con deps.ahora()). Antes de enviar cada ola, si
//    en esta llamada ya se hizo al menos un envío y se pasó el límite, devuelve "parcial" con el progreso y quien llama
//    vuelve a llamar con el mismo plan.
//    Al retomar (otra llamada) se relee el WMS y estadoDeTrozos marca como "hecho" los trozos que ya se planificaron
//    (lo planificado de cada línea siempre es un prefijo de sus trozos): esas olas se saltean y no se repite nada.

import type { ClaveLinea, TipoGrt, TrozoAwada } from "@/schemas/planificacion/grt";

import {
  ESPERA_ASENTAR_MS,
  advertenciaDePlanGenerado,
  desdeDelPlan,
  estaPlanificada,
  formularioDe,
  leerEstado,
  mensajeDe,
  recortar,
  resultadoDe,
  soloSinStock,
  type DepsEjecucion,
  type LineaWms,
} from "./grtEjecucion";
import { claveLinea, conPend, type LineaPlan } from "./grtReglas";

export type PlanAwadaEjecutable = {
  /** Todas las olas llevan el nombre del plan (como en el Panel). */
  nombre: string;
  tipo: TipoGrt;
  /** Obligatorio (N3_ALMACEN): el que sugiere el WMS no es el de AWADA. Vacío = problema, no se envía. */
  sectorIds: number[];
  pickerId: number | null;
  /** Líneas del plan (pedido, grupo, tienda, subola, fecha). */
  lineas: LineaPlan[];
  /** El reparto en olas guardado al cerrar el plan. */
  olas: TrozoAwada[];
  /**
   * Modo Pickeados: los pedidos no están en OD_PENDIENTE, así que una línea está hecha cuando no le quedan unidades sin
   * planificar (no por el estado del pedido). Si el pedido pasó a OD_TERMINADO no se le planifica nada más.
   */
  pickeados?: boolean;
};

export type DepsAwada = DepsEjecucion & {
  /** Reloj en ms (Date.now en producción): mide el tiempo del tramo. */
  ahora(): number;
};

export type EstadoTrozo = "hecho" | "pendiente" | "medias" | "excede";

/**
 * Lo que un tramo le deja al siguiente (se guarda en planificar_grt_planes.progreso): unidades sin surtir por línea,
 * líneas con una ola fallida (sus olas siguientes no se envían), olas ya enviadas por esta corrida, fallas, detalle y
 * avisos. Así el resultado final cuenta todo el plan y no solo el último tramo.
 */
export type ProgresoAwada = {
  sinSurtir: Record<string, number>;
  conFalla: string[];
  enviadas: string[];
  fallas: number;
  detalle: string[];
  avisos: string[];
  sinStock: string[];
};

export const PROGRESO_VACIO: ProgresoAwada = { sinSurtir: {}, conFalla: [], enviadas: [], fallas: 0, detalle: [], avisos: [], sinStock: [] };

export type ResultadoAwada = {
  /** `sin_stock` = todo enviado, sin fallas, y alguna ola no tenía stock (no es una falla). */
  resultado: "ok" | "sin_stock" | "error" | "omitida" | "parcial";
  mensaje: string;
  planificadas: ClaveLinea[];
  /** Envíos de ESTE tramo. */
  envios: number;
  progreso: ProgresoAwada;
};

type EstadoLinea = Pick<LineaWms, "estado" | "uniPend">;

// Unidades que le quedan por planificar a una línea según el WMS: las unidades restantes si el pedido sigue pendiente, si no 0.
// (estaPlanificada mira el pedido entero; una línea planificada en parte sigue pendiente con menos unidades restantes.)
const unidadesPend = (l: EstadoLinea): number => (estaPlanificada(l) ? 0 : l.uniPend);
// Modo Pickeados: solo las unidades restantes (el pedido nunca está en OD_PENDIENTE).
const unidadesPendPickeado = (l: EstadoLinea): number =>
  l.estado === "OD_TERMINADO" || !Number.isFinite(l.uniPend) ? 0 : Math.max(0, l.uniPend);
const pendDe = (pickeados: boolean | undefined) => (pickeados ? unidadesPendPickeado : unidadesPend);

/**
 * Lo que tiene que cumplir un plan de AWADA para poder enviarse: sector elegido (el que sugiere el WMS no es el de
 * AWADA), trozos bien formados y que cubran exactamente las líneas del plan. null si está bien.
 */
export function problemaDePlanAwada(plan: PlanAwadaEjecutable): string | null {
  if (!Array.isArray(plan.sectorIds) || plan.sectorIds.length === 0) return "El plan de AWADA no trae sector (el que sugiere el WMS no es el de AWADA).";
  if (!Array.isArray(plan.olas) || plan.olas.length === 0) return "El plan de AWADA no trae el reparto en olas (o está ilegible).";
  const delPlan = new Set(plan.lineas.map(claveLinea));
  const conTrozos = new Set<string>();
  for (const t of plan.olas) {
    if (!Number.isSafeInteger(t.unidades) || t.unidades < 1 || !Number.isSafeInteger(t.ola) || t.ola < 1 || !t.subola) return "El reparto en olas del plan tiene un trozo inválido.";
    if (!delPlan.has(claveLinea(t))) return `El reparto en olas tiene una línea (${t.pedido} · ${t.grupo}) que no es del plan.`;
    conTrozos.add(claveLinea(t));
  }
  const sinTrozos = plan.lineas.find((l) => !conTrozos.has(claveLinea(l)));
  if (sinTrozos) return `La línea ${sinTrozos.pedido} · ${sinTrozos.grupo} no tiene trozos en el reparto en olas.`;
  return null;
}

type Ola = { id: string; subola: string; ola: number; trozos: TrozoAwada[] };

const idOla = (t: Pick<TrozoAwada, "subola" | "ola">): string => `${t.subola}\u0002${t.ola}`;

/** Las olas del plan: los trozos agrupados por (subola, ola), en orden alfabético de subola y número de ola. */
export function olasDe(plan: { olas: readonly TrozoAwada[] }): Ola[] {
  const mapa = new Map<string, Ola>();
  for (const t of plan.olas) {
    const id = idOla(t);
    const o = mapa.get(id) ?? { id, subola: t.subola, ola: t.ola, trozos: [] };
    o.trozos.push(t);
    mapa.set(id, o);
  }
  return [...mapa.values()].sort((a, b) => a.subola.localeCompare(b.subola) || a.ola - b.ola);
}

/**
 * Qué trozos ya figuran planificados en el WMS. De cada línea se sabe cuánto había que planificar (la suma de sus
 * trozos) y cuánto le queda hoy: lo que falta de esa diferencia ya se planificó y se reparte en orden de ola (las olas
 * de una línea siempre se envían en orden). `sinSurtir` son las unidades que el WMS dejó sin planificar por falta de
 * stock en esta corrida. Cada trozo queda "hecho", "pendiente", "medias" (la cuenta cae en el medio de un trozo: el WMS
 * tiene algo que este reparto no explica) o "excede" (a la línea le quedan MÁS unidades que las del plan).
 * El resultado está indexado por el objeto trozo (los mismos objetos de `plan.olas`).
 */
export function estadoDeTrozos(
  plan: { olas: readonly TrozoAwada[]; pickeados?: boolean },
  estado: ReadonlyMap<string, EstadoLinea>,
  sinSurtir: ReadonlyMap<string, number> = new Map(),
): Map<TrozoAwada, EstadoTrozo> {
  const unidadesPend = pendDe(plan.pickeados);
  const porLinea = new Map<string, TrozoAwada[]>();
  for (const t of plan.olas) {
    const c = claveLinea(t);
    const lista = porLinea.get(c) ?? [];
    lista.push(t);
    porLinea.set(c, lista);
  }
  const resultado = new Map<TrozoAwada, EstadoTrozo>();
  for (const [clave, trozos] of porLinea) {
    trozos.sort((a, b) => a.ola - b.ola);
    const total = trozos.reduce((s, t) => s + t.unidades, 0);
    const l = estado.get(clave);
    // Lo que el WMS dejó sin surtir sigue figurando pendiente pero ya se mandó: no cuenta como pendiente del plan.
    const hecho = l ? total - (unidadesPend(l) - (sinSurtir.get(clave) ?? 0)) : 0;
    let acum = 0;
    for (const t of trozos) {
      const ini = acum;
      acum += t.unidades;
      resultado.set(t, hecho < 0 ? "excede" : acum <= hecho ? "hecho" : ini >= hecho ? "pendiente" : "medias");
    }
  }
  return resultado;
}

/**
 * Planifica un plan de AWADA: una ola del WMS por (subola, ola), cada una con el nombre del plan y, por línea, el trozo
 * como punto de picking. Se lee la grilla del WMS antes de la primera ola y otra vez después de cada envío: una misma
 * línea aparece en varias olas y cada envío cambia sus unidades pendientes, así que hay que confirmar que bajaron
 * EXACTAMENTE el trozo (o menos, si el WMS avisó faltante de stock). Ver el comentario de arriba del archivo.
 */
export async function ejecutarOlasAwada(
  plan: PlanAwadaEjecutable,
  deps: DepsAwada,
  opciones: { enviados: ("ok" | "error")[]; pausaSeg: number; limiteMs: number; progreso?: ProgresoAwada },
): Promise<ResultadoAwada> {
  const inicio = deps.ahora();
  const unidadesPend = pendDe(plan.pickeados);
  const { enviados, pausaSeg, limiteMs } = opciones;
  const previo = opciones.progreso ?? PROGRESO_VACIO;
  const sinSurtir = new Map<string, number>(Object.entries(previo.sinSurtir));
  const lineasConFalla = new Set<string>(previo.conFalla);
  const enviadas = new Set<string>(previo.enviadas);
  const detalle = [...previo.detalle];
  const avisosDeStock = [...previo.avisos];
  const olasSinStock = [...previo.sinStock];
  let fallas = previo.fallas;
  const progreso = (): ProgresoAwada => ({
    sinSurtir: Object.fromEntries(sinSurtir),
    conFalla: [...lineasConFalla],
    enviadas: [...enviadas],
    fallas,
    detalle,
    avisos: avisosDeStock,
    sinStock: olasSinStock,
  });
  const fin = (r: Omit<ResultadoAwada, "progreso">): ResultadoAwada => ({ ...r, progreso: progreso() });

  const problema = problemaDePlanAwada(plan);
  if (problema) return fin({ resultado: "error", mensaje: `${problema} No se envió el plan.`, planificadas: [], envios: 0 });

  const desde = desdeDelPlan(plan);
  let estadoInicial: LineaWms[];
  try {
    estadoInicial = await leerEstado(deps, desde, plan.lineas, plan.tipo);
  } catch (err) {
    // Antes de enviar nada en este tramo: el plan queda como estaba. Si es la primera vez, error sin envíos; si viene de
    // un tramo anterior, se vuelve a intentar en el próximo tramo.
    if (enviadas.size > 0) {
      return fin({ resultado: "parcial", mensaje: `No pude leer el WMS (${mensajeDe(err)}); sigue en el próximo tramo.`, planificadas: [], envios: 0 });
    }
    return fin({ resultado: "error", mensaje: `No pude verificar el estado de los pedidos en el WMS (${mensajeDe(err)}): no se envió el plan.`, planificadas: [], envios: 0 });
  }

  const olas = olasDe(plan);
  const estado = new Map<string, LineaWms>(estadoInicial.map((l) => [claveLinea(l), l] as const));
  const hechas = new Set<string>();
  const sinEnviarAhora: string[] = [];
  // Una ola que no se envía queda en el detalle en su lugar (sin repetirla si ya la anotó un tramo anterior).
  const noEnviada = (texto: string) => {
    sinEnviarAhora.push(texto);
    if (!detalle.includes(texto)) detalle.push(texto);
  };
  let salteadas = 0;
  let envios = 0;

  // Líneas con todos sus trozos en olas ya planificadas (enviadas o salteadas por ya planificadas).
  const planificadas = (): ClaveLinea[] =>
    plan.lineas
      .filter((l) => plan.olas.filter((t) => claveLinea(t) === claveLinea(l)).every((t) => hechas.has(idOla(t))))
      .map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda }));

  for (const o of olas) {
    const etiqueta = `${o.subola} ola ${o.ola}`;
    const claves = o.trozos.map(claveLinea);
    if (enviadas.has(o.id)) {
      // Ya se envió en un tramo anterior (bien, sin stock o con falla): nunca se reenvía ni se vuelve a anotar.
      if (o.trozos.every((t) => estadoDeTrozos(plan, estado, sinSurtir).get(t) === "hecho")) hechas.add(o.id);
      continue;
    }
    if (claves.some((c) => lineasConFalla.has(c))) {
      noEnviada(`${etiqueta}: no se envió porque una de sus líneas falló en una ola anterior`);
      continue;
    }
    const estadosTrozos = estadoDeTrozos(plan, estado, sinSurtir);
    const estados = o.trozos.map((t) => estadosTrozos.get(t));
    if (estados.every((e) => e === "hecho")) {
      hechas.add(o.id);
      if (!enviadas.has(o.id)) {
        salteadas++;
        detalle.push(`${etiqueta}: ya estaba planificada`);
      }
      continue;
    }
    const corto = o.trozos.find((t) => unidadesPend(estado.get(claveLinea(t)) ?? { estado: "", uniPend: 0 }) < t.unidades);
    const todasPendientes = estados.every((e) => e === "pendiente");
    if (!todasPendientes || corto) {
      for (const c of claves) lineasConFalla.add(c);
      const causa =
        corto && todasPendientes
          ? `la línea ${corto.pedido} · ${corto.grupo} tiene menos unidades pendientes en el WMS que las del trozo (${corto.unidades})`
          : "el WMS muestra estas líneas planificadas a medias o con otras cantidades que las del plan";
      noEnviada(`${etiqueta}: ${causa}, no se envió`);
      continue;
    }

    // Tiempo del tramo: con al menos un envío hecho en esta llamada y el límite cumplido, sigue en el próximo tramo.
    if (envios > 0 && deps.ahora() - inicio >= limiteMs) {
      return fin({
        resultado: "parcial",
        mensaje: `Avance: ${hechas.size} de ${olas.length} olas planificadas; sigue en el próximo tramo.`,
        planificadas: planificadas(),
        envios,
      });
    }

    const antes = new Map(o.trozos.map((t) => [claveLinea(t), unidadesPend(estado.get(claveLinea(t)) ?? { estado: "", uniPend: 0 })] as const));
    if (envios > 0 && pausaSeg > 0) await deps.esperar(pausaSeg * 1000);
    const lineasEnvio = o.trozos.map((t) => ({ pedido: t.pedido, grupo: t.grupo, tienda: t.tienda, puntoPicking: String(t.unidades) }));
    let respuesta: { status: number; cuerpo: string } | null = null;
    let falloEnvio: string | null = null;
    try {
      // Modo Pickeados: las olas terminan en " PEND".
      const nombre = plan.pickeados ? conPend(plan.nombre) : plan.nombre;
      respuesta = await deps.enviar(formularioDe({ nombre, tipo: plan.tipo, lineas: lineasEnvio }, plan.sectorIds, plan.pickerId));
    } catch (err) {
      falloEnvio = mensajeDe(err);
    }
    envios++;
    const resultadoWms = respuesta ? resultadoDe(respuesta.cuerpo) : null;
    const avisos = respuesta && resultadoWms === "ADVERTENCIA" ? advertenciaDePlanGenerado(respuesta.cuerpo) : null;
    const exito = resultadoWms === "EXITO" || avisos !== null;
    const sinStock = respuesta && !exito ? soloSinStock(respuesta.cuerpo) : null;

    // Se relee el WMS aunque haya fallado el envío: una respuesta perdida no significa que no se haya planificado.
    await deps.esperar(ESPERA_ASENTAR_MS);
    let despues: LineaWms[];
    try {
      despues = await leerEstado(deps, desde, o.trozos, plan.tipo);
    } catch (err) {
      // No se sabe cuánto quedó planificado de estas líneas: no se mandan sus olas siguientes, pero el plan sigue.
      fallas++;
      enviados.push("error");
      enviadas.add(o.id);
      for (const c of claves) lineasConFalla.add(c);
      detalle.push(`${etiqueta}: se envió pero no pude verificar el resultado (${mensajeDe(err)}); revisá en el WMS antes de repetir`);
      continue;
    }
    const despuesPorClave = new Map(despues.map((l) => [claveLinea(l), l] as const));
    // Con faltante de stock (avisos o sin stock) puede haber quedado menos planificado que el trozo: se acepta entre
    // "nada" y "todo el trozo" y lo que sobra se anota como sin surtir.
    const tolerante = avisos !== null || sinStock !== null;
    let verificada = true;
    const sobrantes: { c: string; sobran: number }[] = [];
    for (const t of o.trozos) {
      const c = claveLinea(t);
      const v = despuesPorClave.get(c);
      if (v) estado.set(c, v);
      const previoU = antes.get(c) ?? 0;
      const esperado = previoU - t.unidades;
      const ahora = v ? unidadesPend(v) : null;
      if (ahora === null || (tolerante ? ahora < esperado || ahora > previoU : ahora !== esperado)) verificada = false;
      else if (ahora > esperado) sobrantes.push({ c, sobran: ahora - esperado });
    }

    const bien = (exito || sinStock !== null) && verificada;
    enviados.push(bien ? "ok" : "error");
    enviadas.add(o.id);
    if (bien) {
      hechas.add(o.id);
      for (const x of sobrantes) sinSurtir.set(x.c, (sinSurtir.get(x.c) ?? 0) + x.sobran);
      if (sinStock) {
        olasSinStock.push(`${etiqueta}: ${recortar(sinStock.join(" · "))}`);
        detalle.push(`${etiqueta}: sin stock`);
      } else if (avisos) {
        const quedaron = sobrantes.length > 0 ? ` (quedaron ${sobrantes.reduce((a, x) => a + x.sobran, 0)} u. sin planificar)` : "";
        avisosDeStock.push(`${etiqueta}: ${recortar(avisos.join(" · "))}${quedaron}`);
        detalle.push(`${etiqueta}: EXITO con avisos de stock`);
      } else {
        detalle.push(`${etiqueta}: EXITO`);
      }
      continue;
    }
    fallas++;
    for (const c of claves) lineasConFalla.add(c);
    const causa =
      falloEnvio !== null
        ? `el envío falló (${recortar(falloEnvio)})`
        : !exito && !sinStock
          ? `el WMS respondió ${resultadoWms || "algo inesperado"} (HTTP ${respuesta?.status ?? "?"}): ${recortar(respuesta?.cuerpo)}`
          : sinStock
            ? "el WMS respondió sin stock pero las unidades pendientes cambiaron (revisá en el WMS antes de repetir)"
            : "el WMS respondió EXITO pero las unidades pendientes no bajaron exactamente lo enviado (revisá en el WMS antes de repetir)";
    detalle.push(`${etiqueta}: ${causa}`);
  }

  if (enviadas.size === 0 && envios === 0) {
    return fin({ resultado: "omitida", mensaje: detalle.join(" | ") || "No había nada para planificar.", planificadas: planificadas(), envios });
  }
  if (fallas === 0 && sinEnviarAhora.length === 0) {
    const total = enviadas.size;
    const nota = salteadas > 0 ? ` (${salteadas} ya estaban planificadas)` : "";
    const avisos = avisosDeStock.length > 0 ? ` · con avisos del WMS (SKU sin stock o con surtido parcial): ${avisosDeStock.join(" | ")}` : "";
    if (olasSinStock.length > 0) {
      const conStock = total - olasSinStock.length;
      const inicioMsj = conStock > 0 ? `EXITO en ${conStock} ${conStock === 1 ? "ola" : "olas"}${nota} · ` : "";
      return fin({
        resultado: "sin_stock",
        mensaje: `${inicioMsj}Sin stock en ${olasSinStock.length} ${olasSinStock.length === 1 ? "ola" : "olas"} (quedan pendientes en el WMS): ${olasSinStock.join(" | ")}${avisos}`,
        planificadas: planificadas(),
        envios,
      });
    }
    return fin({ resultado: "ok", mensaje: `EXITO en ${total} ${total === 1 ? "ola" : "olas"}${nota}${avisos}`, planificadas: planificadas(), envios });
  }
  if (olasSinStock.length > 0) detalle.push(`sin stock: ${olasSinStock.join(" | ")}`);
  return fin({ resultado: "error", mensaje: detalle.join(" | "), planificadas: planificadas(), envios });
}
