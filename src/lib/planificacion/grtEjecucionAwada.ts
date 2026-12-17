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
//  - `sinSurtir` entra y sale (opciones.sinSurtir / resultado.sinSurtir) para que el próximo tramo lo siga teniendo.
//  - TIEMPO POR TRAMO: una llamada corre como mucho `limiteMs` (medido con deps.ahora()). Antes de enviar cada ola, si
//    en esta llamada ya se hizo al menos un envío y se pasó el límite, se deja de enviar:
//      · sin fallas ni olas no enviadas en este tramo → resultado "parcial" ("Avance: X de Y olas planificadas; sigue en
//        el próximo tramo."), para que quien llama vuelva a llamar con el mismo plan;
//      · con fallas → "error" con el detalle y cuántas olas quedaron sin enviar por tiempo (no se reintenta nada).
//    Al retomar (otra llamada) se relee el WMS y estadoDeTrozos marca como "hecho" los trozos que ya se planificaron
//    (lo planificado de cada línea siempre es un prefijo de sus trozos): esas olas se saltean y no se repite nada.

import type { ClaveLinea, TipoGrt, TrozoAwada } from "@/schemas/planificacion/grt";

import {
  ESPERA_ASENTAR_MS,
  advertenciaDePlanGenerado,
  debeCortar,
  desdeDelPlan,
  estaPlanificada,
  formularioDe,
  leerEstado,
  mensajeDe,
  recortar,
  resultadoDe,
  type DepsEjecucion,
  type LineaWms,
} from "./grtEjecucion";
import { claveLinea, type LineaPlan } from "./grtReglas";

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
};

export type DepsAwada = DepsEjecucion & {
  /** Reloj en ms (Date.now en producción): mide el tiempo del tramo. */
  ahora(): number;
};

export type EstadoTrozo = "hecho" | "pendiente" | "medias" | "excede";

export type ResultadoAwada = {
  resultado: "ok" | "error" | "omitida" | "parcial";
  mensaje: string;
  planificadas: ClaveLinea[];
  envios: number;
  /** Unidades que el WMS dejó sin planificar por falta de stock, por línea (claveLinea). Se pasa al tramo siguiente. */
  sinSurtir: Record<string, number>;
};

type EstadoLinea = Pick<LineaWms, "estado" | "uniPend">;

// Unidades que le quedan por planificar a una línea según el WMS: las unidades restantes si el pedido sigue pendiente, si no 0.
// (estaPlanificada mira el pedido entero; una línea planificada en parte sigue pendiente con menos unidades restantes.)
const unidadesPend = (l: EstadoLinea): number => (estaPlanificada(l) ? 0 : l.uniPend);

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
  plan: { olas: readonly TrozoAwada[] },
  estado: ReadonlyMap<string, EstadoLinea>,
  sinSurtir: ReadonlyMap<string, number> = new Map(),
): Map<TrozoAwada, EstadoTrozo> {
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
 * como punto de picking. A diferencia de ejecutarPlan, se lee la grilla del WMS antes de la primera ola y otra vez
 * después de cada envío: una misma línea aparece en varias olas y cada envío cambia sus unidades pendientes, así que hay
 * que confirmar que bajaron EXACTAMENTE el trozo. Reglas:
 *  - Antes de enviar: cada trozo de la ola tiene que figurar pendiente según el WMS de AHORA y la línea tiene que tener
 *    al menos esas unidades. Si la ola ya estaba planificada se saltea (reanudar una corrida cortada, o el tramo
 *    siguiente, no repite nada); si el WMS tiene algo a medias no se envía.
 *  - Después de enviar: las unidades pendientes de cada línea tienen que haber bajado exactamente el trozo (una línea
 *    que llega a 0 queda planificada). Con una ADVERTENCIA de "PLAN GENERADO" (faltante de stock) puede haber quedado
 *    menos planificado de lo pedido; eso se informa pero no es una falla.
 *  - Si una ola falla (o no se puede verificar) las olas siguientes de esas mismas líneas no se envían: así lo
 *    planificado de cada línea siempre es un prefijo de sus trozos y se puede retomar sin dudas.
 *  - `enviados` es la lista compartida de la corrida ("ok"/"error"): con ella se corta por fallas seguidas (debeCortar).
 *  - Tiempo por tramo (`limiteMs`): ver el comentario de arriba del archivo.
 */
export async function ejecutarOlasAwada(
  plan: PlanAwadaEjecutable,
  deps: DepsAwada,
  opciones: { enviados: ("ok" | "error")[]; pausaSeg: number; limiteMs: number; sinSurtir?: Readonly<Record<string, number>> },
): Promise<ResultadoAwada> {
  const inicio = deps.ahora();
  const { enviados, pausaSeg, limiteMs } = opciones;

  const problema = problemaDePlanAwada(plan);
  const sinSurtir = new Map<string, number>(Object.entries(opciones.sinSurtir ?? {}));
  const conSurtir = (r: Omit<ResultadoAwada, "sinSurtir">): ResultadoAwada => ({ ...r, sinSurtir: Object.fromEntries(sinSurtir) });
  if (problema) return conSurtir({ resultado: "error", mensaje: `${problema} No se envió el plan.`, planificadas: [], envios: 0 });

  const desde = desdeDelPlan(plan);
  let estadoInicial: LineaWms[];
  try {
    estadoInicial = await leerEstado(deps, desde, plan.lineas, plan.tipo);
  } catch (err) {
    return conSurtir({ resultado: "error", mensaje: `No pude verificar el estado de los pedidos en el WMS (${mensajeDe(err)}): no se envió el plan.`, planificadas: [], envios: 0 });
  }

  const olas = olasDe(plan);
  const estado = new Map<string, LineaWms>(estadoInicial.map((l) => [claveLinea(l), l] as const));
  const lineasConFalla = new Set<string>();
  const hechas = new Set<string>();
  const detalle: string[] = [];
  const avisosDeStock: string[] = [];
  let salteadas = 0;
  let sinEnviar = 0;
  let fallas = 0;
  let cortada = false;
  let envios = 0;
  let interrumpida = false;

  // Líneas con todos sus trozos en olas ya planificadas (enviadas en este tramo o salteadas por ya planificadas).
  const planificadas = (): ClaveLinea[] =>
    plan.lineas
      .filter((l) => plan.olas.filter((t) => claveLinea(t) === claveLinea(l)).every((t) => hechas.has(idOla(t))))
      .map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda }));

  for (const [i, o] of olas.entries()) {
    const etiqueta = `${o.subola} ola ${o.ola}`;
    if (debeCortar(enviados)) {
      cortada = true;
      sinEnviar += olas.length - i;
      detalle.push(`se cortó antes de ${etiqueta}`);
      break;
    }
    const claves = o.trozos.map(claveLinea);
    if (claves.some((c) => lineasConFalla.has(c))) {
      sinEnviar++;
      detalle.push(`${etiqueta}: no se envió porque una de sus líneas falló en una ola anterior`);
      continue;
    }
    const estadosTrozos = estadoDeTrozos(plan, estado, sinSurtir);
    const estados = o.trozos.map((t) => estadosTrozos.get(t));
    if (estados.every((e) => e === "hecho")) {
      salteadas++;
      hechas.add(o.id);
      detalle.push(`${etiqueta}: ya estaba planificada`);
      continue;
    }
    const corto = o.trozos.find((t) => unidadesPend(estado.get(claveLinea(t)) ?? { estado: "", uniPend: 0 }) < t.unidades);
    const todasPendientes = estados.every((e) => e === "pendiente");
    if (!todasPendientes || corto) {
      sinEnviar++;
      for (const c of claves) lineasConFalla.add(c);
      const causa =
        corto && todasPendientes
          ? `la línea ${corto.pedido} · ${corto.grupo} tiene menos unidades pendientes en el WMS que las del trozo (${corto.unidades})`
          : "el WMS muestra estas líneas planificadas a medias o con otras cantidades que las del plan";
      detalle.push(`${etiqueta}: ${causa}, no se envió`);
      continue;
    }

    // Tiempo del tramo: con al menos un envío hecho en esta llamada y el límite cumplido, no se envía más.
    if (envios > 0 && deps.ahora() - inicio >= limiteMs) {
      if (fallas === 0 && sinEnviar === 0) {
        const avisos = avisosDeStock.length > 0 ? ` Avisos del WMS en este tramo: ${avisosDeStock.join(" | ")}` : "";
        return conSurtir({
          resultado: "parcial",
          mensaje: `Avance: ${hechas.size} de ${olas.length} olas planificadas; sigue en el próximo tramo.${avisos}`,
          planificadas: planificadas(),
          envios,
        });
      }
      const quedan = olas.length - i;
      sinEnviar += quedan;
      detalle.push(quedan === 1 ? "quedó 1 ola sin enviar por tiempo" : `quedaron ${quedan} olas sin enviar por tiempo`);
      break;
    }

    // Se verificó arriba que todas las líneas de la ola están en `estado` (si no, `corto` las frena).
    const antes = new Map(o.trozos.map((t) => [claveLinea(t), unidadesPend(estado.get(claveLinea(t)) ?? { estado: "", uniPend: 0 })] as const));
    if (envios > 0 && pausaSeg > 0) await deps.esperar(pausaSeg * 1000);
    const lineasEnvio = o.trozos.map((t) => ({ pedido: t.pedido, grupo: t.grupo, tienda: t.tienda, puntoPicking: String(t.unidades) }));
    let respuesta: { status: number; cuerpo: string } | null = null;
    let falloEnvio: string | null = null;
    try {
      respuesta = await deps.enviar(formularioDe({ nombre: plan.nombre, tipo: plan.tipo, lineas: lineasEnvio }, plan.sectorIds, plan.pickerId));
    } catch (err) {
      falloEnvio = mensajeDe(err);
    }
    envios++;
    const resultadoWms = respuesta ? resultadoDe(respuesta.cuerpo) : null;
    const avisos = respuesta && resultadoWms === "ADVERTENCIA" ? advertenciaDePlanGenerado(respuesta.cuerpo) : null;
    const exito = resultadoWms === "EXITO" || avisos !== null;

    // Se relee el WMS aunque haya fallado el envío: una respuesta perdida no significa que no se haya planificado.
    await deps.esperar(ESPERA_ASENTAR_MS);
    let despues: LineaWms[];
    try {
      despues = await leerEstado(deps, desde, o.trozos, plan.tipo);
    } catch (err) {
      fallas++;
      enviados.push("error");
      for (const c of claves) lineasConFalla.add(c);
      detalle.push(`${etiqueta}: se envió pero no pude verificar el resultado (${mensajeDe(err)}); revisá en el WMS antes de repetir`);
      interrumpida = true;
      sinEnviar += olas.length - i - 1;
      break;
    }
    const despuesPorClave = new Map(despues.map((l) => [claveLinea(l), l] as const));
    let verificada = true;
    const sobrantes: { c: string; sobran: number }[] = [];
    for (const t of o.trozos) {
      const c = claveLinea(t);
      const v = despuesPorClave.get(c);
      if (v) estado.set(c, v);
      const previo = antes.get(c) ?? 0;
      const esperado = previo - t.unidades;
      const ahora = v ? unidadesPend(v) : null;
      if (ahora === null || (avisos ? ahora < esperado || ahora > previo : ahora !== esperado)) verificada = false;
      else if (ahora > esperado) sobrantes.push({ c, sobran: ahora - esperado });
    }

    enviados.push(exito && verificada ? "ok" : "error");
    if (exito && verificada) {
      hechas.add(o.id);
      for (const s of sobrantes) sinSurtir.set(s.c, (sinSurtir.get(s.c) ?? 0) + s.sobran);
      if (avisos) {
        const quedaron = sobrantes.length > 0 ? ` (quedaron ${sobrantes.reduce((a, s) => a + s.sobran, 0)} u. sin planificar)` : "";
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
        : !exito
          ? `el WMS respondió ${resultadoWms || "algo inesperado"} (HTTP ${respuesta?.status ?? "?"}): ${recortar(respuesta?.cuerpo)}`
          : "el WMS respondió EXITO pero las unidades pendientes no bajaron exactamente lo enviado (revisá en el WMS antes de repetir)";
    detalle.push(`${etiqueta}: ${causa}`);
  }

  if (envios === 0) return conSurtir({ resultado: "omitida", mensaje: detalle.join(" | ") || "No había nada para planificar.", planificadas: planificadas(), envios });
  const completo = fallas === 0 && sinEnviar === 0 && !cortada && !interrumpida;
  if (completo) {
    const nota = salteadas > 0 ? ` (${salteadas} ya estaban planificadas)` : "";
    const avisos = avisosDeStock.length > 0 ? ` · con avisos del WMS (SKU sin stock o con surtido parcial): ${avisosDeStock.join(" | ")}` : "";
    return conSurtir({ resultado: "ok", mensaje: `EXITO en ${envios} ${envios === 1 ? "ola" : "olas"}${nota}${avisos}`, planificadas: planificadas(), envios });
  }
  return conSurtir({ resultado: "error", mensaje: detalle.join(" | "), planificadas: planificadas(), envios });
}
