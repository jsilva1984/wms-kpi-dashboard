// Planificar pedidos No Ecom (Pedidos por GR&T): lectura de la grilla del WMS y ejecución de un plan contra el WMS.
// Port de applogistica/wms-reportes/planificar-grt.js (el Agente Local) SIN lo de AWADA (F4). Solo servidor, pero sin
// red ni base: todo lo que toca el WMS entra por `DepsEjecucion` (así se prueba con un WMS falso).
//
// ESCRITURA: el único punto que escribe en el WMS es deps.enviar (POST wms/planificar_picking_grupo_tienda, el mismo
// submit que la ventana "Planificar picking consolidado" del menú Reposición / B2B).
//
// Un plan se planifica como una OLA POR SUBOLA: la ola que el cierre le asignó a cada línea (CAL/PERF, RESTO o TODOS,
// partidas en A, B… para no pasar de 3.000 u.). Cada subola es un envío al WMS con el nombre del plan (CAL/PERF puede
// llevar el suyo; las partidas agregan su letra). Reglas:
//  - Antes de enviar se verifica que las líneas sigan pendientes en el WMS. Una subola toda planificada se saltea; una
//    que mezcla pendientes y planificadas no se envía. Nunca se planifica dos veces la misma línea.
//  - Una subola cuenta como planificada solo si el WMS respondió EXITO y sus líneas quedaron sin pendiente. Una
//    ADVERTENCIA con "PLAN GENERADO" (algún SKU sin stock o con surtido parcial) también cuenta: el WMS armó la ola.
//  - Una ADVERTENCIA de solo "no hay stock en el sector indicado" (sin PLAN GENERADO) no es falla: el plan queda
//    "sin_stock" y esas líneas siguen pendientes en el WMS.
//  - Un plan nunca se corta a la mitad: se mandan todas sus olas aunque alguna falle. Si fallan FALLAS_SEGUIDAS_PARA_CORTAR
//    envíos seguidos se corta la corrida ENTRE planes (planificar_grt_resultado): probablemente se cayó la sesión o el WMS.
//  - Hay una pausa entre dos envíos para no apilar planificaciones sobre el WMS.

import type { ClaveLinea, TipoGrt } from "@/schemas/planificacion/grt";

import { claveLinea, esGrupoPlanificable, nombreDeOla, type LineaPlan } from "./grtReglas";

const TIPOS: readonly string[] = ["REP", "B2B"];
const ESTADO_PENDIENTE = "OD_PENDIENTE";
export const FALLAS_SEGUIDAS_PARA_CORTAR = 3;
export const ESPERA_ASENTAR_MS = 1500;
const MAX_TEXTO = 400;

export const mensajeDe = (err: unknown): string => (err instanceof Error ? err.message : String(err));
export const recortar = (texto: string | null | undefined): string => String(texto || "").replace(/\s+/g, " ").slice(0, MAX_TEXTO);

// ---------------------------------------------------------------------------------------------
// Lectura de la grilla (pedido/find_resumen_grupo_tienda_by)
// ---------------------------------------------------------------------------------------------

/** Una fila de la grilla "Pedidos por GR&T" del WMS, ya interpretada. */
export type LineaWms = {
  pedido: string;
  grupo: string;
  tienda: string;
  tipoOrden: string | null;
  estado: string | null;
  nombrePedido: string | null;
  seller: string | null;
  uni: number;
  uniPend: number;
  /** YYYY-MM-DD */
  fecha: string | null;
  /** Columna "Pick." de la grilla: se manda tal cual al planificar (sin él el WMS falla con "null"). */
  puntoPicking: string | null;
  /** "Es retira?" (1 retira, 0 transporte). El WMS solo lo completa cuando la consulta pide tipo_orden=B2B. */
  retira: boolean | null;
};

const texto = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  return String(v).trim() || null;
};

/** Unidades: vacío (null, undefined o "") es 0; número o texto numérico, entero redondeado; otra cosa, null (basura). */
function unidades(v: unknown): number | null {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (t === "") return 0;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** "yyyy-mm-dd": el WMS manda fecha_creacion ya así; si faltara, sale de fecha_creacion_str ("dd/mm/yyyy hh:mm:ss"). */
function fechaCreacion(f: Record<string, unknown>): string | null {
  const iso = texto(f.fecha_creacion);
  if (iso && /^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const dmy = texto(f.fecha_creacion_str);
  const m = dmy ? dmy.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/) : null;
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/**
 * Una fila de la grilla como línea; null si no se puede identificar (pedido, grupo o tienda vacíos) o si sus unidades
 * son ilegibles (no se adivina).
 */
export function aLineaWms(fila: Record<string, unknown>): LineaWms | null {
  const pedido = texto(fila.nro_pedido);
  const grupo = texto(fila.grupo);
  const tienda = texto(fila.tienda);
  if (!pedido || !grupo || !tienda) return null;
  const uni = unidades(fila.unidades);
  const uniPend = unidades(fila.unidades_restantes);
  if (uni === null || uniPend === null) return null;
  const r = fila.retira_cliente;
  return {
    pedido,
    grupo,
    tienda,
    tipoOrden: texto(fila.tipo_orden),
    estado: texto(fila.estado_pedido),
    nombrePedido: texto(fila.nombre),
    seller: texto(fila.razon_social),
    uni,
    uniPend,
    fecha: fechaCreacion(fila),
    puntoPicking: texto(fila.punto_picking),
    retira: r === 1 || r === "1" ? true : r === 0 || r === "0" ? false : null,
  };
}

/** Línea pendiente de planificar: Reposición o B2B, de un grupo planificable, pedido OD_PENDIENTE y con unidades sin planificar. */
export function esPendiente(l: LineaWms): boolean {
  return (
    l.tipoOrden !== null &&
    TIPOS.includes(l.tipoOrden) &&
    esGrupoPlanificable(l.grupo) &&
    l.estado === ESTADO_PENDIENTE &&
    Number.isFinite(l.uniPend) &&
    l.uniPend >= 1 &&
    Number.isFinite(l.uni)
  );
}

/**
 * Estados de pedido del modo AWADA "Pickeados" (decisión del usuario 22/12/2026): el pedido ya se pickeó (o se
 * planificó en parte) y le quedan unidades sin planificar. OD_TERMINADO queda afuera aunque tenga unidades restantes.
 */
export const ESTADOS_PICKEADOS: readonly string[] = ["OD_PICKEADA", "OD_PLANIFICADA"];

/** Línea del modo Pickeados (cualquier marca): igual que esPendiente pero con el pedido en OD_PICKEADA u OD_PLANIFICADA. */
export function esPendientePickeado(l: LineaWms): boolean {
  return (
    l.tipoOrden !== null &&
    TIPOS.includes(l.tipoOrden) &&
    esGrupoPlanificable(l.grupo) &&
    l.estado !== null &&
    ESTADOS_PICKEADOS.includes(l.estado) &&
    Number.isFinite(l.uniPend) &&
    l.uniPend >= 1 &&
    Number.isFinite(l.uni)
  );
}

/** Una línea ya no espera planificación: el pedido salió de OD_PENDIENTE o no le quedan unidades sin planificar. */
export const estaPlanificada = (l: Pick<LineaWms, "estado" | "uniPend">): boolean => l.estado !== ESTADO_PENDIENTE || !(l.uniPend >= 1);

/**
 * Modo Pickeados: el pedido nunca está en OD_PENDIENTE, así que una línea ya no espera planificación cuando no le quedan
 * unidades sin planificar (o el pedido pasó a OD_TERMINADO: no se le planifica nada más).
 */
export const estaPlanificadaPickeado = (l: Pick<LineaWms, "estado" | "uniPend">): boolean => l.estado === "OD_TERMINADO" || !(l.uniPend >= 1);

// ---------------------------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------------------------

export type PlanEjecutable = {
  nombre: string;
  nombreCalPerf: string | null;
  unaSolaOla: boolean;
  tipo: TipoGrt;
  /** Sectores del WMS; null = los que sugiere el WMS (deps.sectoresSugeridos). */
  sectorIds: number[] | null;
  pickerId: number | null;
  lineas: LineaPlan[];
  /** Modo Pickeados: "ya planificada" se decide por las unidades sin planificar, no por OD_PENDIENTE. */
  pickeados?: boolean;
};

/**
 * Lo que enviaría el formulario de la ventana. Va urlencoded porque el combo Sector es de selección múltiple y repite
 * el campo `sectores`. Cada línea lleva su punto de picking tal como lo muestra la grilla del WMS.
 */
export function formularioDe(
  plan: { nombre: string; tipo: TipoGrt; lineas: (ClaveLinea & { puntoPicking: string })[] },
  sectorIds: number[],
  pickerId: number | null
): URLSearchParams {
  const form = new URLSearchParams();
  form.append("type", "OLA");
  form.append("nombre", plan.nombre);
  for (const id of sectorIds) form.append("sectores", String(id));
  if (pickerId !== null) form.append("picker", String(pickerId));
  plan.lineas.forEach((l, i) => {
    form.append(`paquetes[${i}].nro_pedido`, l.pedido);
    form.append(`paquetes[${i}].grupo`, l.grupo);
    form.append(`paquetes[${i}].tienda`, l.tienda);
    form.append(`paquetes[${i}].punto_picking`, l.puntoPicking);
  });
  form.append("tipo_orden", plan.tipo);
  return form;
}

/**
 * Separa las líneas de un plan por subola, en orden alfabético (así el orden de los envíos es siempre el mismo). Una
 * línea sin subola va por su grupo. La subola de cada línea es la ola del WMS que le asignó el cierre del plan
 * (olasDelPlan: CAL/PERF, RESTO o TODOS, partidas en A, B… para no pasar del límite de unidades del WMS).
 */
export function subolasDe<L extends { grupo: string; subola: string }>(plan: { lineas: L[] }): { subola: string; lineas: L[] }[] {
  const porSubola = new Map<string, L[]>();
  for (const l of plan.lineas) {
    const subola = l.subola || l.grupo;
    const lista = porSubola.get(subola) ?? [];
    lista.push(l);
    porSubola.set(subola, lista);
  }
  return [...porSubola.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([subola, lineas]) => ({ subola, lineas }));
}

/**
 * Fecha (YYYY-MM-DD) desde la que alcanza con leer la grilla para ver las líneas de un plan: el día anterior al pedido
 * más viejo (por si la fecha del WMS y la guardada difieren en un día). null si alguna línea no trae fecha: se lee
 * entonces el período completo.
 */
export function desdeDelPlan(plan: { lineas: { fecha: string | null }[] }): string | null {
  const fechas: string[] = [];
  for (const l of plan.lineas) {
    if (typeof l.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.fecha)) return null;
    fechas.push(l.fecha);
  }
  if (fechas.length === 0) return null;
  const masVieja = fechas.reduce((a, b) => (b < a ? b : a));
  const d = new Date(`${masVieja}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** "EXITO", "ERROR", "ADVERTENCIA"... de una respuesta JSON del WMS; null si no es JSON o no trae resultado. */
export function resultadoDe(cuerpo: string): string | null {
  try {
    const json: unknown = JSON.parse(cuerpo);
    return esObjeto(json) && typeof json.resultado === "string" && json.resultado ? json.resultado : null;
  } catch {
    return null;
  }
}

/**
 * Respuesta ADVERTENCIA con "PLAN GENERADO": la ola se armó, pero el WMS avisa que algún SKU no tiene stock o se surte
 * parcial. Es lo normal al planificar con faltantes y no es una falla. Devuelve los avisos (sin el "PLAN GENERADO" y
 * sin etiquetas) o null si no es una advertencia con plan generado (una ADVERTENCIA sin plan generado sí es falla).
 */
export function advertenciaDePlanGenerado(cuerpo: string): string[] | null {
  let json: unknown;
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return null;
  }
  if (!esObjeto(json) || json.resultado !== "ADVERTENCIA") return null;
  const crudos: unknown = json.mensajes;
  if (!Array.isArray(crudos)) return null;
  const mensajes = crudos.filter((m: unknown): m is string => typeof m === "string");
  if (!mensajes.some((m) => /PLAN GENERADO/i.test(m))) return null;
  return mensajes
    .filter((m) => !/PLAN GENERADO/i.test(m))
    .map((m) => m.replace(/<[^>]*>/g, "").replace(/^@/, "").trim())
    .filter(Boolean);
}

const SIN_STOCK = /no puede surtirse porque no hay stock/i;
/** ERROR del WMS cuando ninguna unidad de la ola tiene stock (visto el 22/12/2026 en un plan AWADA · Pickeados). */
const SIN_UNIDADES_DISPONIBLES = /no se encontraron unidades disponibles/i;
export const MENSAJE_SIN_UNIDADES = "No se encontraron unidades disponibles (sin stock)";

/**
 * Respuesta del WMS que solo dice que no había nada con stock para planificar. Es el resultado normal de planificar
 * algo sin stock (por ejemplo las unidades que quedaron pendientes de un plan anterior), no una falla: la línea sigue
 * pendiente en el WMS (pedido del usuario: "esto no es un error, es el resultado esperado cuando no hay stock"). Dos
 * formas:
 *  - ADVERTENCIA sin "PLAN GENERADO" con todos los mensajes "El SKU … no puede surtirse porque no hay stock en el sector
 *    indicado" → devuelve esos avisos limpios.
 *  - ERROR con todos los mensajes "… No se han podido planificar los paquetes, no se encontraron unidades disponibles"
 *    → devuelve [MENSAJE_SIN_UNIDADES].
 * null si la respuesta es otra cosa (eso sí es una falla).
 */
export function soloSinStock(cuerpo: string): string[] | null {
  let json: unknown;
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return null;
  }
  if (!esObjeto(json) || !Array.isArray(json.mensajes)) return null;
  const mensajes = (json.mensajes as unknown[])
    .filter((m): m is string => typeof m === "string")
    .map((m) => m.replace(/<[^>]*>/g, "").replace(/^@/, "").trim())
    .filter(Boolean);
  if (mensajes.length === 0) return null;
  if (json.resultado === "ERROR") return mensajes.every((m) => SIN_UNIDADES_DISPONIBLES.test(m)) ? [MENSAJE_SIN_UNIDADES] : null;
  if (json.resultado !== "ADVERTENCIA") return null;
  if (mensajes.some((m) => /PLAN GENERADO/i.test(m) || !SIN_STOCK.test(m))) return null;
  return mensajes;
}

/** Resultado de un plan. `sin_stock` = planificado lo que se pudo y alguna ola no tenía stock (no es una falla). */
export type ResultadoPlan = "ok" | "sin_stock" | "error" | "omitida";

export type DepsEjecucion = {
  /** Líneas de la grilla del WMS (solo del tipo pedido) desde `desde` (YYYY-MM-DD) o del período completo si es null. */
  estadoLineas(desde: string | null, tipo: TipoGrt): Promise<LineaWms[]>;
  /** Sectores que sugiere el WMS (los que precarga la ventana). */
  sectoresSugeridos(): Promise<number[]>;
  /** POST del formulario de planificación. Único punto que escribe en el WMS. */
  enviar(form: URLSearchParams): Promise<{ status: number; cuerpo: string }>;
  esperar(ms: number): Promise<void>;
};

/**
 * Estado actual de las líneas de un plan. Se lee solo desde `desde` (mucho más rápido que todo el período); si alguna
 * línea no aparece en esa ventana se relee el período completo antes de dar algo por inexistente.
 */
export async function leerEstado(deps: DepsEjecucion, desde: string | null, lineas: ClaveLinea[], tipo: TipoGrt): Promise<LineaWms[]> {
  let estado = await deps.estadoLineas(desde, tipo);
  if (desde) {
    const presentes = new Set(estado.map(claveLinea));
    if (lineas.some((l) => !presentes.has(claveLinea(l)))) estado = await deps.estadoLineas(null, tipo);
  }
  return estado;
}

const clavesDe = (lineas: ClaveLinea[]): ClaveLinea[] => lineas.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda }));

type Mandada = {
  s: { subola: string; lineas: LineaPlan[] };
  exito: boolean;
  respuesta: { status: number; cuerpo: string } | null;
  falloEnvio: string | null;
  resultadoWms: string | null;
  avisos: string[] | null;
  /** La ola no tenía nada con stock (ver soloSinStock). */
  sinStock: string[] | null;
};

/**
 * Planifica un plan: una ola del WMS por subola. `enviados` es la lista compartida de resultados de envío de toda la
 * corrida ("ok" / "error"): se le suma cada envío y con ella se corta por fallas seguidas. Se lee la grilla dos veces
 * por plan: antes de enviar (para no planificar lo que ya no está pendiente) y una vez después de todos los envíos
 * (para confirmar). `planificadas` son las líneas que quedaron planificadas aunque el plan en conjunto haya fallado, y
 * `envios` cuántos envíos se hicieron (para decidir si hace falta pausa antes del plan siguiente).
 */
export async function ejecutarPlan(
  plan: PlanEjecutable,
  deps: DepsEjecucion,
  opciones: { enviados: ("ok" | "error")[]; pausaSeg: number }
): Promise<{ resultado: ResultadoPlan; mensaje: string; planificadas: ClaveLinea[]; envios: number }> {
  const { enviados, pausaSeg } = opciones;
  const planificada = plan.pickeados ? estaPlanificadaPickeado : estaPlanificada;
  const sinEnvio = (resultado: "error" | "omitida", mensaje: string) => ({ resultado, mensaje, planificadas: [], envios: 0 });
  const desde = desdeDelPlan(plan);

  let estado: LineaWms[];
  try {
    estado = await leerEstado(deps, desde, plan.lineas, plan.tipo);
  } catch (err) {
    return sinEnvio("error", `No pude verificar el estado de los pedidos en el WMS (${mensajeDe(err)}): no se envió el plan.`);
  }
  const porClave = new Map(estado.map((l) => [claveLinea(l), l] as const));
  const faltan = plan.lineas.filter((l) => !porClave.has(claveLinea(l)));
  if (faltan.length > 0) {
    return sinEnvio("omitida", `No encontré en el WMS ${faltan.length} de las líneas del plan (${faltan.slice(0, 3).map((l) => `${l.pedido} · ${l.grupo}`).join(", ")}): no se envió.`);
  }
  // Ya se verificó que todas las líneas están: esto nunca falla.
  const enWms = (l: ClaveLinea): LineaWms => {
    const v = porClave.get(claveLinea(l));
    if (!v) throw new Error(`Falta la línea ${l.pedido} · ${l.grupo} en la lectura del WMS.`);
    return v;
  };
  const tipos = [...new Set(plan.lineas.map((l) => enWms(l).tipoOrden))];
  if (tipos.length !== 1 || tipos[0] !== plan.tipo) {
    return sinEnvio("omitida", `Las líneas del plan no son todas ${plan.tipo} en el WMS (${tipos.join(", ")}): no se envió.`);
  }

  let sectorIds: number[];
  try {
    sectorIds = plan.sectorIds ?? (await deps.sectoresSugeridos());
  } catch (err) {
    return sinEnvio("error", `${mensajeDe(err)} No se envió el plan.`);
  }
  if (sectorIds.length === 0) return sinEnvio("error", "El WMS no sugirió un sector de picking y el plan no tiene uno elegido. No se envió el plan.");
  const pickerId = plan.pickerId;

  const subolas = subolasDe(plan);
  const planificadas: ClaveLinea[] = [];
  const detalle: string[] = [];
  const mandadas: Mandada[] = [];
  let salteadas = 0;
  let sinEnviar = 0;

  // Un plan nunca se corta a la mitad: aunque una ola falle se mandan las demás (el corte por fallas seguidas es entre
  // planes de la corrida, ver planificar_grt_resultado).
  for (const s of subolas) {
    const actuales = s.lineas.map(enWms);
    const yaPlanificadas = actuales.filter(planificada).length;
    if (yaPlanificadas === actuales.length) {
      salteadas++;
      planificadas.push(...clavesDe(s.lineas));
      detalle.push(`${s.subola}: ya estaba planificada`);
      continue;
    }
    if (yaPlanificadas > 0) {
      sinEnviar++;
      detalle.push(`${s.subola}: mezcla líneas ya planificadas con pendientes, no se envió`);
      continue;
    }
    // Cada línea viaja con el punto de picking que el WMS muestra hoy; si alguna no lo trae no se manda a ciegas.
    const lineasEnvio: (ClaveLinea & { puntoPicking: string })[] = [];
    let sinPunto = 0;
    for (const l of s.lineas) {
      const puntoPicking = enWms(l).puntoPicking;
      if (puntoPicking) lineasEnvio.push({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, puntoPicking });
      else sinPunto++;
    }
    if (sinPunto > 0) {
      sinEnviar++;
      detalle.push(`${s.subola}: ${sinPunto} línea(s) sin punto de picking en el WMS, no se envió`);
      continue;
    }

    if (mandadas.length > 0 && pausaSeg > 0) await deps.esperar(pausaSeg * 1000);

    let respuesta: { status: number; cuerpo: string } | null = null;
    let falloEnvio: string | null = null;
    try {
      respuesta = await deps.enviar(formularioDe({ nombre: nombreDeOla(plan, s.subola), tipo: plan.tipo, lineas: lineasEnvio }, sectorIds, pickerId));
    } catch (err) {
      falloEnvio = mensajeDe(err);
    }
    const resultadoWms = respuesta ? resultadoDe(respuesta.cuerpo) : null;
    // ADVERTENCIA con plan generado (faltantes de stock) es un envío bien hecho: ver advertenciaDePlanGenerado.
    const avisos = respuesta && resultadoWms === "ADVERTENCIA" ? advertenciaDePlanGenerado(respuesta.cuerpo) : null;
    const exito = resultadoWms === "EXITO" || avisos !== null;
    const sinStock = respuesta && !exito ? soloSinStock(respuesta.cuerpo) : null;
    enviados.push(exito || sinStock ? "ok" : "error");
    mandadas.push({ s, exito, respuesta, falloEnvio, resultadoWms, avisos, sinStock });
  }

  const envios = mandadas.length;
  if (envios === 0) {
    // Nada se envió: o todo estaba ya planificado o alguna subola no se pudo enviar.
    return { resultado: "omitida", mensaje: detalle.join(" | ") || "No había nada para planificar.", planificadas, envios };
  }

  // Una sola verificación para todo el plan, una vez que el WMS asentó las planificaciones.
  await deps.esperar(ESPERA_ASENTAR_MS);
  let despues: LineaWms[];
  try {
    despues = await leerEstado(deps, desde, mandadas.flatMap((m) => m.s.lineas), plan.tipo);
  } catch (err) {
    detalle.push(`se enviaron ${envios} ${envios === 1 ? "ola" : "olas"} pero no pude verificar el resultado (${mensajeDe(err)}); revisá en el WMS antes de repetir`);
    return { resultado: "error", mensaje: detalle.join(" | "), planificadas, envios };
  }
  const despuesPorClave = new Map(despues.map((l) => [claveLinea(l), l] as const));
  let fallas = 0;
  const avisosDeStock: string[] = [];
  const olasSinStock: string[] = [];
  for (const m of mandadas) {
    const hechas = m.s.lineas.every((l) => {
      const v = despuesPorClave.get(claveLinea(l));
      return v !== undefined && planificada(v);
    });
    if (m.sinStock) {
      // No había nada con stock: las líneas siguen pendientes (vuelven al árbol) y no es una falla.
      if (hechas) planificadas.push(...clavesDe(m.s.lineas));
      olasSinStock.push(`${m.s.subola}: ${recortar(m.sinStock.join(" · "))}`);
      detalle.push(`${m.s.subola}: sin stock`);
      continue;
    }
    // Con avisos de stock el WMS puede dejar unidades sin surtir en la línea: no se exige que figure toda planificada.
    if (m.exito && (hechas || m.avisos)) {
      planificadas.push(...clavesDe(m.s.lineas));
      if (m.avisos) {
        avisosDeStock.push(`${m.s.subola}: ${recortar(m.avisos.join(" · "))}`);
        detalle.push(`${m.s.subola}: EXITO con avisos de stock`);
      } else {
        detalle.push(`${m.s.subola}: EXITO`);
      }
      continue;
    }
    fallas++;
    const causa =
      m.falloEnvio !== null
        ? `el envío falló (${recortar(m.falloEnvio)})`
        : !m.exito
          ? `el WMS respondió ${m.resultadoWms || "algo inesperado"} (HTTP ${m.respuesta?.status ?? "?"}): ${recortar(m.respuesta?.cuerpo)}`
          : "el WMS respondió EXITO pero las líneas no figuran planificadas";
    detalle.push(`${m.s.subola}: ${causa}${hechas ? " (las líneas figuran planificadas: revisá en el WMS)" : ""}`);
    if (hechas) planificadas.push(...clavesDe(m.s.lineas));
  }

  const completo = fallas === 0 && sinEnviar === 0;
  if (completo) {
    const nota = salteadas > 0 ? ` (${salteadas} ya estaban planificadas)` : "";
    const avisos = avisosDeStock.length > 0 ? ` · con avisos del WMS (SKU sin stock o con surtido parcial): ${avisosDeStock.join(" | ")}` : "";
    if (olasSinStock.length > 0) {
      const conStock = envios - olasSinStock.length;
      const inicio = conStock > 0 ? `EXITO en ${conStock} ${conStock === 1 ? "ola" : "olas"}${nota} · ` : "";
      return {
        resultado: "sin_stock",
        mensaje: `${inicio}Sin stock en ${olasSinStock.length} ${olasSinStock.length === 1 ? "ola" : "olas"} (quedan pendientes en el WMS): ${olasSinStock.join(" | ")}${avisos}`,
        planificadas,
        envios,
      };
    }
    return { resultado: "ok", mensaje: `EXITO en ${envios} ${envios === 1 ? "ola" : "olas"}${nota}${avisos}`, planificadas, envios };
  }
  if (olasSinStock.length > 0) detalle.push(`sin stock: ${olasSinStock.join(" | ")}`);
  return { resultado: "error", mensaje: detalle.join(" | "), planificadas, envios };
}
