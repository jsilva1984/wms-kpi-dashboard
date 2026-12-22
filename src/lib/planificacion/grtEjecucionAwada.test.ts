import { describe, expect, it } from "vitest";

import type { TipoGrt, TrozoAwada } from "@/schemas/planificacion/grt";

import { armarOlasAwada, subolaAwada } from "./grtAwada";
import { advertenciaDePlanGenerado, resultadoDe, type LineaWms } from "./grtEjecucion";
import {
  ejecutarOlasAwada,
  estadoDeTrozos,
  olasDe,
  problemaDePlanAwada,
  type DepsAwada,
  type PlanAwadaEjecutable,
} from "./grtEjecucionAwada";
import { claveLinea } from "./grtReglas";

const EXITO = JSON.stringify({ resultado: "EXITO", mensajes: ["<b>PLAN GENERADO</b>"] });
const ERROR = JSON.stringify({ resultado: "ERROR", mensajes: ["No hay stock"] });
const ADVERTENCIA = JSON.stringify({
  resultado: "ADVERTENCIA",
  mensajes: ["<b>PLAN GENERADO</b>", "@El SKU V2711201%024 no puede surtirse porque no hay stock en el sector indicado"],
});

// ADVERTENCIA sin plan generado y solo con faltantes: no había stock (respuesta real del WMS).
const SIN_STOCK = JSON.stringify({
  resultado: "ADVERTENCIA",
  mensajes: ["@El SKU V2711251%95U no puede surtirse porque no hay stock en el sector indicado"],
});

// ---------------------------------------------------------------------------------------------
// WMS falso
// ---------------------------------------------------------------------------------------------

/** planifica: false = el WMS no toca nada; sinSurtir = unidades de cada línea del envío que quedan sin planificar. */
type Respuesta = { status: number; cuerpo: string; planifica?: boolean; sinSurtir?: number };

/**
 * Guarda las unidades pendientes de cada línea. Un envío con EXITO (o ADVERTENCIA con PLAN GENERADO) descuenta de cada
 * línea el punto_picking enviado (menos `sinSurtir`). `esperar` resuelve al instante; el reloj avanza `msPorEnvio` con
 * cada envío.
 */
function crearWms(opciones: { responder?: (n: number, form: URLSearchParams) => Respuesta; msPorEnvio?: number } = {}) {
  const estado = new Map<string, LineaWms>();
  const envios: URLSearchParams[] = [];
  const esperas: number[] = [];
  const lecturas: { desde: string | null; tipo: TipoGrt }[] = [];
  let reloj = 0;

  const cargar = (lineas: { pedido: string; grupo: string; tienda: string; uniPend: number }[], tipo: TipoGrt = "REP") => {
    for (const l of lineas) {
      estado.set(claveLinea(l), {
        pedido: l.pedido,
        grupo: l.grupo,
        tienda: l.tienda,
        tipoOrden: tipo,
        estado: "OD_PENDIENTE",
        nombrePedido: null,
        seller: "AWADA",
        uni: l.uniPend,
        uniPend: l.uniPend,
        fecha: null,
        puntoPicking: String(l.uniPend),
        retira: null,
      });
    }
  };
  const fijar = (pedido: string, grupo: string, tienda: string, uniPend: number) => {
    const k = claveLinea({ pedido, grupo, tienda });
    const l = estado.get(k);
    if (!l) throw new Error(`no existe ${k}`);
    estado.set(k, { ...l, uniPend });
  };
  const pend = (pedido: string, grupo: string, tienda: string) => estado.get(claveLinea({ pedido, grupo, tienda }))?.uniPend;

  const deps: DepsAwada = {
    ahora: () => reloj,
    esperar: async (ms) => {
      esperas.push(ms);
    },
    estadoLineas: async (desde, tipo) => {
      lecturas.push({ desde, tipo });
      return [...estado.values()].map((l) => ({ ...l }));
    },
    sectoresSugeridos: async () => [99],
    enviar: async (form) => {
      envios.push(form);
      reloj += opciones.msPorEnvio ?? 0;
      const r = opciones.responder ? opciones.responder(envios.length, form) : { status: 200, cuerpo: EXITO };
      const generado = resultadoDe(r.cuerpo) === "EXITO" || advertenciaDePlanGenerado(r.cuerpo) !== null;
      if (r.planifica !== false && generado) {
        for (let i = 0; form.has(`paquetes[${i}].nro_pedido`); i++) {
          const k = claveLinea({
            pedido: form.get(`paquetes[${i}].nro_pedido`) ?? "",
            grupo: form.get(`paquetes[${i}].grupo`) ?? "",
            tienda: form.get(`paquetes[${i}].tienda`) ?? "",
          });
          const l = estado.get(k);
          if (!l) continue;
          const pedidas = Number(form.get(`paquetes[${i}].punto_picking`));
          const baja = Math.max(0, Math.min(l.uniPend, pedidas) - (r.sinSurtir ?? 0));
          estado.set(k, { ...l, uniPend: l.uniPend - baja });
        }
      }
      return { status: r.status, cuerpo: r.cuerpo };
    },
  };
  return { estado, envios, esperas, lecturas, cargar, fijar, pend, deps };
}

/** "pedido/grupo/tienda=punto_picking" de cada paquete de un envío. */
const paquetesDe = (form: URLSearchParams): string[] => {
  const salida: string[] = [];
  for (let i = 0; form.has(`paquetes[${i}].nro_pedido`); i++) {
    salida.push(`${form.get(`paquetes[${i}].nro_pedido`)}/${form.get(`paquetes[${i}].grupo`)}/${form.get(`paquetes[${i}].tienda`)}=${form.get(`paquetes[${i}].punto_picking`)}`);
  }
  return salida;
};

type LineaDePrueba = { pedido: string; grupo: string; tienda: string; uniPend: number };
const ln = (pedido: string, grupo: string, uniPend: number, tienda = "T-1"): LineaDePrueba => ({ pedido, grupo, tienda, uniPend });

/** Plan AWADA armado con armarOlasAwada (por grupo, de a N unidades). */
function planAwada(lineas: LineaDePrueba[], n: number, o: Partial<PlanAwadaEjecutable> = {}): PlanAwadaEjecutable {
  const conSubola = lineas.map((l) => ({ ...l, subola: subolaAwada(l.grupo), fecha: null }));
  const r = armarOlasAwada(conSubola, n);
  if (!r.ok) throw new Error(r.error);
  return {
    nombre: "AW MARTES PRO",
    tipo: "REP",
    sectorIds: [5],
    pickerId: 7,
    lineas: conSubola.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, subola: l.subola, fecha: l.fecha })),
    olas: r.trozos,
    ...o,
  };
}

// BUZOS: P1 20 u. + P2 25 u.; REMERAS: P1 30 u. Con N = 30: BUZOS ola 1 (P1 20 + P2 10), BUZOS ola 2 (P2 15),
// REMERAS ola 1 (P1 30). La línea P2 · BUZOS queda partida entre dos olas.
const LINEAS_BASE = [ln("P1", "BUZOS", 20), ln("P2", "BUZOS", 25), ln("P1", "REMERAS", 30)];

const correr = (plan: PlanAwadaEjecutable, deps: DepsAwada, o: { enviados?: ("ok" | "error")[]; pausaSeg?: number; limiteMs?: number } = {}) =>
  ejecutarOlasAwada(plan, deps, { enviados: o.enviados ?? [], pausaSeg: o.pausaSeg ?? 0, limiteMs: o.limiteMs ?? Number.POSITIVE_INFINITY });

// ---------------------------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------------------------

describe("problemaDePlanAwada, olasDe y estadoDeTrozos", () => {
  it("problemaDePlanAwada: sector, reparto y cobertura exacta de las líneas", () => {
    const plan = planAwada(LINEAS_BASE, 30);
    expect(problemaDePlanAwada(plan)).toBeNull();
    expect(problemaDePlanAwada({ ...plan, sectorIds: [] })).toMatch(/no trae sector/);
    expect(problemaDePlanAwada({ ...plan, olas: [] })).toMatch(/no trae el reparto en olas/);
    expect(problemaDePlanAwada({ ...plan, olas: [...plan.olas, { ...plan.olas[0], unidades: 0 }] })).toMatch(/trozo inválido/);
    expect(problemaDePlanAwada({ ...plan, olas: [...plan.olas, { ...plan.olas[0], pedido: "PX" }] })).toMatch(/\(PX · BUZOS\) que no es del plan/);
    expect(problemaDePlanAwada({ ...plan, olas: plan.olas.filter((t) => t.grupo !== "REMERAS") })).toMatch(/La línea P1 · REMERAS no tiene trozos/);
  });

  it("olasDe agrupa por (subola, ola) en orden de subola y número de ola", () => {
    const plan = planAwada(LINEAS_BASE, 30);
    expect(olasDe(plan).map((o) => [o.subola, o.ola, o.trozos.map((t) => `${t.pedido}:${t.unidades}`)])).toEqual([
      ["BUZOS", 1, ["P1:20", "P2:10"]],
      ["BUZOS", 2, ["P2:15"]],
      ["REMERAS", 1, ["P1:30"]],
    ]);
  });

  it("estadoDeTrozos: hecho, pendiente, medias y excede según lo que le queda a cada línea", () => {
    const t = (ola: number, unidades: number): TrozoAwada => ({ pedido: "P1", grupo: "G", tienda: "T", subola: "G", ola, unidades });
    const olas = [t(1, 10), t(2, 10), t(3, 5)];
    const k = claveLinea(olas[0]);
    const con = (uniPend: number, sinSurtir = 0) => {
      const m = estadoDeTrozos({ olas }, new Map([[k, { estado: "OD_PENDIENTE", uniPend }]]), new Map([[k, sinSurtir]]));
      return olas.map((x) => m.get(x));
    };
    expect(con(25)).toEqual(["pendiente", "pendiente", "pendiente"]);
    expect(con(15)).toEqual(["hecho", "pendiente", "pendiente"]);
    expect(con(5)).toEqual(["hecho", "hecho", "pendiente"]);
    expect(con(0)).toEqual(["hecho", "hecho", "hecho"]);
    expect(con(20)).toEqual(["medias", "pendiente", "pendiente"]);
    expect(con(26)).toEqual(["excede", "excede", "excede"]);
    // Pedido fuera de OD_PENDIENTE: todo planificado.
    const m = estadoDeTrozos({ olas }, new Map([[k, { estado: "OD_PLANIFICADA", uniPend: 25 }]]));
    expect(olas.map((x) => m.get(x))).toEqual(["hecho", "hecho", "hecho"]);
    // Línea que no está en el WMS: todo pendiente.
    const vacio = estadoDeTrozos({ olas }, new Map());
    expect(olas.map((x) => vacio.get(x))).toEqual(["pendiente", "pendiente", "pendiente"]);
  });

  it("estadoDeTrozos en modo Pickeados: mira solo las unidades sin planificar, no el estado del pedido", () => {
    const t = (ola: number, unidades: number): TrozoAwada => ({ pedido: "P1", grupo: "G", tienda: "T", subola: "G", ola, unidades });
    const olas = [t(1, 10), t(2, 3)];
    const k = claveLinea(olas[0]);
    const con = (estado: string, uniPend: number) => {
      const m = estadoDeTrozos({ olas, pickeados: true }, new Map([[k, { estado, uniPend }]]));
      return olas.map((x) => m.get(x));
    };
    expect(con("OD_PICKEADA", 13)).toEqual(["pendiente", "pendiente"]);
    expect(con("OD_PLANIFICADA", 3)).toEqual(["hecho", "pendiente"]);
    expect(con("OD_PLANIFICADA", 0)).toEqual(["hecho", "hecho"]);
    expect(con("OD_PICKEADA", 14)).toEqual(["excede", "excede"]);
    // Pedido terminado: no se le planifica nada más.
    expect(con("OD_TERMINADO", 13)).toEqual(["hecho", "hecho"]);
  });
});

// ---------------------------------------------------------------------------------------------
// ejecutarOlasAwada
// ---------------------------------------------------------------------------------------------

describe("ejecutarOlasAwada", () => {
  it("(a) dos grupos con N=30 y una línea partida: una ola por (subola, ola) con el trozo como punto de picking", async () => {
    const wms = crearWms();
    wms.cargar(LINEAS_BASE);
    const plan = planAwada(LINEAS_BASE, 30);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados, pausaSeg: 2 });
    expect(r).toMatchObject({ resultado: "ok", mensaje: "EXITO en 3 olas", envios: 3 });
    expect(r.planificadas).toEqual([
      { pedido: "P1", grupo: "BUZOS", tienda: "T-1" },
      { pedido: "P2", grupo: "BUZOS", tienda: "T-1" },
      { pedido: "P1", grupo: "REMERAS", tienda: "T-1" },
    ]);
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/BUZOS/T-1=20", "P2/BUZOS/T-1=10"], ["P2/BUZOS/T-1=15"], ["P1/REMERAS/T-1=30"]]);
    expect(wms.envios.every((e) => e.get("nombre") === "AW MARTES PRO" && e.getAll("sectores").join() === "5" && e.get("picker") === "7" && e.get("tipo_orden") === "REP")).toBe(true);
    expect(enviados).toEqual(["ok", "ok", "ok"]);
    // Asentado después de cada ola y la pausa entre envíos.
    expect(wms.esperas).toEqual([1500, 2000, 1500, 2000, 1500]);
    // Una lectura antes y una después de cada ola.
    expect(wms.lecturas).toHaveLength(4);
    expect([wms.pend("P1", "BUZOS", "T-1"), wms.pend("P2", "BUZOS", "T-1"), wms.pend("P1", "REMERAS", "T-1")]).toEqual([0, 0, 0]);
  });

  it("(b) reanudar: la ola ya planificada en el WMS se saltea y se envía la siguiente", async () => {
    const wms = crearWms();
    wms.cargar(LINEAS_BASE);
    // Ya se planificó BUZOS ola 1 (P1 20 y 10 de P2).
    wms.fijar("P1", "BUZOS", "T-1", 0);
    wms.fijar("P2", "BUZOS", "T-1", 15);
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps);
    expect(r).toMatchObject({ resultado: "ok", mensaje: "EXITO en 2 olas (1 ya estaban planificadas)", envios: 2 });
    expect(r.planificadas).toHaveLength(3);
    expect(wms.envios.map(paquetesDe)).toEqual([["P2/BUZOS/T-1=15"], ["P1/REMERAS/T-1=30"]]);
  });

  it("(c) trozos a medias o líneas que exceden el plan no se envían; el resto sí", async () => {
    const lineas = [...LINEAS_BASE, ln("P3", "CAMPERAS", 10)];
    const wms = crearWms();
    wms.cargar(lineas);
    wms.fijar("P2", "BUZOS", "T-1", 20); // 5 u. planificadas: cae en el medio del trozo de 10 → "medias"
    wms.fijar("P1", "REMERAS", "T-1", 40); // más que las 30 del plan → "excede"
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(lineas, 30), wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(r.envios).toBe(1);
    expect(wms.envios.map(paquetesDe)).toEqual([["P3/CAMPERAS/T-1=10"]]);
    expect(r.mensaje).toBe(
      [
        "BUZOS ola 1: el WMS muestra estas líneas planificadas a medias o con otras cantidades que las del plan, no se envió",
        "BUZOS ola 2: no se envió porque una de sus líneas falló en una ola anterior",
        "CAMPERAS ola 1: EXITO",
        "REMERAS ola 1: el WMS muestra estas líneas planificadas a medias o con otras cantidades que las del plan, no se envió",
      ].join(" | "),
    );
    expect(r.planificadas).toEqual([{ pedido: "P3", grupo: "CAMPERAS", tienda: "T-1" }]);
    // No enviar por problemas no cuenta como falla de envío.
    expect(enviados).toEqual(["ok"]);
  });

  it("(c') una línea con menos unidades pendientes que el trozo no se envía", async () => {
    const lineas = [ln("P1", "REMERAS", 30)];
    const wms = crearWms();
    wms.cargar(lineas);
    wms.estado.clear(); // la línea no aparece en el WMS: todo "pendiente" pero sin unidades
    const r = await correr(planAwada(lineas, 30), wms.deps);
    expect(r).toMatchObject({ resultado: "omitida", envios: 0 });
    expect(r.mensaje).toBe("REMERAS ola 1: la línea P1 · REMERAS tiene menos unidades pendientes en el WMS que las del trozo (30), no se envió");
  });

  it("(d) una ola que falla no envía las siguientes de esas líneas, pero sí las de otras", async () => {
    const wms = crearWms({ responder: (n) => (n === 1 ? { status: 200, cuerpo: ERROR, planifica: false } : { status: 200, cuerpo: EXITO }) });
    wms.cargar(LINEAS_BASE);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(r.envios).toBe(2);
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/BUZOS/T-1=20", "P2/BUZOS/T-1=10"], ["P1/REMERAS/T-1=30"]]);
    expect(r.mensaje).toMatch(/^BUZOS ola 1: el WMS respondió ERROR \(HTTP 200\)/);
    expect(r.mensaje).toMatch(/BUZOS ola 2: no se envió porque una de sus líneas falló en una ola anterior/);
    expect(r.mensaje).toMatch(/REMERAS ola 1: EXITO$/);
    expect(r.planificadas).toEqual([{ pedido: "P1", grupo: "REMERAS", tienda: "T-1" }]);
    expect(enviados).toEqual(["error", "ok"]);
  });

  it("(d') EXITO pero las unidades no bajaron exactamente el trozo: falla", async () => {
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: EXITO, sinSurtir: 2 }) });
    const lineas = [ln("P1", "REMERAS", 30)];
    wms.cargar(lineas);
    const r = await correr(planAwada(lineas, 30), wms.deps);
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/las unidades pendientes no bajaron exactamente lo enviado/);
    expect(r.planificadas).toEqual([]);
  });

  it("(e) ADVERTENCIA con PLAN GENERADO y faltante: ok con aviso y las unidades sin planificar", async () => {
    const wms = crearWms({ responder: (n) => (n === 3 ? { status: 200, cuerpo: ADVERTENCIA, sinSurtir: 3 } : { status: 200, cuerpo: EXITO }) });
    wms.cargar(LINEAS_BASE);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps, { enviados });
    expect(r.resultado).toBe("ok");
    expect(r.mensaje).toBe(
      "EXITO en 3 olas · con avisos del WMS (SKU sin stock o con surtido parcial): REMERAS ola 1: El SKU V2711201%024 no puede surtirse porque no hay stock en el sector indicado (quedaron 3 u. sin planificar)",
    );
    expect(r.planificadas).toHaveLength(3);
    expect(enviados).toEqual(["ok", "ok", "ok"]);
    expect(wms.pend("P1", "REMERAS", "T-1")).toBe(3);
  });

  it("(f) límite de tiempo: devuelve parcial y la llamada siguiente termina sin repetir envíos", async () => {
    const wms = crearWms({ msPorEnvio: 1000 });
    wms.cargar(LINEAS_BASE);
    const plan = planAwada(LINEAS_BASE, 30);
    const enviados: ("ok" | "error")[] = [];
    const r1 = await correr(plan, wms.deps, { enviados, pausaSeg: 1, limiteMs: 1500 });
    expect(r1).toMatchObject({ resultado: "parcial", mensaje: "Avance: 2 de 3 olas planificadas; sigue en el próximo tramo.", envios: 2 });
    expect(r1.planificadas).toEqual([
      { pedido: "P1", grupo: "BUZOS", tienda: "T-1" },
      { pedido: "P2", grupo: "BUZOS", tienda: "T-1" },
    ]);
    expect(wms.envios).toHaveLength(2);
    // No se gasta la pausa en una ola que no se va a enviar.
    expect(wms.esperas).toEqual([1500, 1000, 1500]);

    const r2 = await correr(plan, wms.deps, { enviados, pausaSeg: 1, limiteMs: 1500 });
    expect(r2).toMatchObject({ resultado: "ok", mensaje: "EXITO en 1 ola (2 ya estaban planificadas)", envios: 1 });
    expect(r2.planificadas).toHaveLength(3);
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/BUZOS/T-1=20", "P2/BUZOS/T-1=10"], ["P2/BUZOS/T-1=15"], ["P1/REMERAS/T-1=30"]]);
    expect(enviados).toEqual(["ok", "ok", "ok"]);
  });

  it("(f') el límite no corta antes del primer envío del tramo", async () => {
    const wms = crearWms({ msPorEnvio: 1000 });
    wms.cargar(LINEAS_BASE);
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps, { limiteMs: 0 });
    expect(r).toMatchObject({ resultado: "parcial", mensaje: "Avance: 1 de 3 olas planificadas; sigue en el próximo tramo.", envios: 1 });
  });

  it("(g) tiempo agotado con una falla: el plan no se corta, sigue en el tramo siguiente y termina con error", async () => {
    const lineas = [...LINEAS_BASE, ln("P3", "CAMPERAS", 10)];
    const wms = crearWms({ msPorEnvio: 1000, responder: (n) => (n === 1 ? { status: 200, cuerpo: ERROR, planifica: false } : { status: 200, cuerpo: EXITO }) });
    wms.cargar(lineas);
    const plan = planAwada(lineas, 30);
    const t1 = await correr(plan, wms.deps, { limiteMs: 500 });
    expect(t1.resultado).toBe("parcial");
    expect(t1.envios).toBe(1);
    expect(t1.progreso.fallas).toBe(1);
    // El tramo siguiente arranca con el progreso guardado: no reenvía BUZOS ola 1 ni la 2 (línea con falla).
    const t2 = await ejecutarOlasAwada(plan, wms.deps, { enviados: [], pausaSeg: 0, limiteMs: 500, progreso: t1.progreso });
    expect(t2.resultado).toBe("parcial");
    const t3 = await ejecutarOlasAwada(plan, wms.deps, { enviados: [], pausaSeg: 0, limiteMs: 500, progreso: t2.progreso });
    expect(t3.resultado).toBe("error");
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/BUZOS/T-1=20", "P2/BUZOS/T-1=10"], ["P3/CAMPERAS/T-1=10"], ["P1/REMERAS/T-1=30"]]);
    // El mensaje final cuenta todo el plan, no solo el último tramo.
    expect(t3.mensaje).toMatch(/^BUZOS ola 1: el WMS respondió ERROR/);
    expect(t3.mensaje).toMatch(/BUZOS ola 2: no se envió porque una de sus líneas falló en una ola anterior/);
    expect(t3.mensaje).toMatch(/CAMPERAS ola 1: EXITO/);
    expect(t3.mensaje).toMatch(/REMERAS ola 1: EXITO/);
    expect(t3.mensaje.match(/BUZOS ola 1/g)).toHaveLength(1);
  });

  it("(h) un plan nunca se corta a la mitad: con todas las olas en error se envían igual las 5", async () => {
    const lineas = ["A", "B", "C", "D", "E"].map((g) => ln("P1", g, 10));
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: ERROR, planifica: false }) });
    wms.cargar(lineas);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(lineas, 30), wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(wms.envios).toHaveLength(5);
    expect(r.mensaje).not.toMatch(/se cortó/);
    expect(enviados).toEqual(["error", "error", "error", "error", "error"]);

    // Aunque la corrida venga con 3 fallas seguidas, el plan tomado se envía entero.
    const otro = crearWms();
    otro.cargar(lineas);
    const r2 = await correr(planAwada(lineas, 30), otro.deps, { enviados: ["error", "error", "error"] });
    expect(r2).toMatchObject({ resultado: "ok", envios: 5 });
  });

  it("(h') una ola sin stock no es falla: se sigue con las demás olas (también de la misma línea) y el plan queda 'sin_stock'", async () => {
    // Línea de 40 u. con N = 30 (30 + 10) y otra de 10. La ola 1 de REMERAS no tiene stock: el WMS no planifica nada.
    const lineas = [ln("P1", "REMERAS", 40), ln("P2", "BUZOS", 10)];
    const wms = crearWms({ responder: (n) => (n === 2 ? { status: 200, cuerpo: SIN_STOCK, planifica: false } : { status: 200, cuerpo: EXITO }) });
    wms.cargar(lineas);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(lineas, 30), wms.deps, { enviados });
    expect(wms.envios.map(paquetesDe)).toEqual([["P2/BUZOS/T-1=10"], ["P1/REMERAS/T-1=30"], ["P1/REMERAS/T-1=10"]]);
    expect(r.resultado).toBe("sin_stock");
    expect(r.mensaje).toMatch(/^EXITO en 2 olas · Sin stock en 1 ola \(quedan pendientes en el WMS\): REMERAS ola 1: El SKU V2711251%95U/);
    // Las 30 u. sin stock quedan pendientes en el WMS.
    expect(wms.pend("P1", "REMERAS", "T-1")).toBe(30);
    expect(enviados).toEqual(["ok", "ok", "ok"]);
  });

  it("(h'') el ERROR 'no se encontraron unidades disponibles' es sin stock, no falla (plan Pickeados del 22/12/2026)", async () => {
    const SIN_UNIDADES = JSON.stringify({
      resultado: "ERROR",
      mensajes: ["@Error al guardar planificación de picking: No se han podido planificar los paquetes, no se encontraron unidades disponibles"],
    });
    const lineas = [ln("P1", "DECO", 2)];
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: SIN_UNIDADES, planifica: false }) });
    wms.cargar(lineas);
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(lineas, 30), wms.deps, { enviados });
    expect(r.resultado).toBe("sin_stock");
    expect(r.mensaje).toMatch(/No se encontraron unidades disponibles \(sin stock\)/);
    expect(wms.pend("P1", "DECO", "T-1")).toBe(2);
    expect(enviados).toEqual(["ok"]);
  });

  it("(h''') en modo Pickeados las olas se mandan terminadas en PEND", async () => {
    const lineas = [ln("P1", "REMERAS", 40)];
    const wms = crearWms();
    wms.cargar(lineas);
    const plan = planAwada(lineas, 30, { pickeados: true });
    await correr(plan, wms.deps, { enviados: [] });
    expect(wms.envios.map((e) => e.get("nombre"))).toEqual([`${plan.nombre} PEND`, `${plan.nombre} PEND`]);
  });

  it("(i) sin sector: error sin leer ni enviar", async () => {
    const wms = crearWms();
    wms.cargar(LINEAS_BASE);
    const r = await correr(planAwada(LINEAS_BASE, 30, { sectorIds: [] }), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envios: 0, planificadas: [] });
    expect(r.mensaje).toMatch(/^El plan de AWADA no trae sector/);
    expect(wms.envios).toHaveLength(0);
    expect(wms.lecturas).toHaveLength(0);
  });

  it("si no se puede leer el WMS antes de empezar no se envía", async () => {
    const wms = crearWms();
    wms.cargar(LINEAS_BASE);
    wms.deps.estadoLineas = async () => {
      throw new TypeError("fetch failed");
    };
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps);
    expect(r).toMatchObject({ resultado: "error", mensaje: "No pude verificar el estado de los pedidos en el WMS (fetch failed): no se envió el plan.", planificadas: [], envios: 0 });
    expect(wms.envios).toHaveLength(0);
  });

  it("si no se puede verificar después de un envío no se mandan más olas de esas líneas, pero el plan sigue", async () => {
    const wms = crearWms();
    wms.cargar(LINEAS_BASE);
    const original = wms.deps.estadoLineas;
    let n = 0;
    wms.deps.estadoLineas = async (desde, tipo) => {
      n++;
      if (n === 2) throw new TypeError("fetch failed");
      return original(desde, tipo);
    };
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(planAwada(LINEAS_BASE, 30), wms.deps, { enviados });
    expect(r).toMatchObject({ resultado: "error", envios: 2 });
    expect(r.mensaje).toMatch(/^BUZOS ola 1: se envió pero no pude verificar el resultado \(fetch failed\); revisá en el WMS antes de repetir/);
    expect(r.mensaje).toMatch(/BUZOS ola 2: no se envió porque una de sus líneas falló en una ola anterior/);
    expect(enviados).toEqual(["error", "ok"]);
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/BUZOS/T-1=20", "P2/BUZOS/T-1=10"], ["P1/REMERAS/T-1=30"]]);
  });
});

describe("faltante de stock en una línea partida (corrección del signo del Panel)", () => {
  it("con 5 u. sin surtir en la ola 1, la ola 2 de la misma línea igual se envía y el plan termina ok", async () => {
    // Línea de 40 u. con N = 30: ola 1 = 30, ola 2 = 10. En la ola 1 el WMS deja 5 u. sin surtir.
    const wms = crearWms({ responder: (n) => (n === 1 ? { status: 200, cuerpo: ADVERTENCIA, sinSurtir: 5 } : { status: 200, cuerpo: EXITO }) });
    wms.cargar([ln("P1", "REMERAS", 40)]);
    const plan = planAwada([ln("P1", "REMERAS", 40)], 30);
    const r = await ejecutarOlasAwada(plan, wms.deps, { enviados: [], pausaSeg: 0, limiteMs: 1e9 });
    expect(r.resultado).toBe("ok");
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/REMERAS/T-1=30"], ["P1/REMERAS/T-1=10"]]);
    // Quedan pendientes solo las 5 u. sin stock.
    expect(wms.pend("P1", "REMERAS", "T-1")).toBe(5);
    expect(r.progreso.sinSurtir).toEqual({ [claveLinea({ pedido: "P1", grupo: "REMERAS", tienda: "T-1" })]: 5 });
  });

  it("el faltante pasa al tramo siguiente: al retomar, la ola 2 se envía y la 1 no se repite", async () => {
    const wms = crearWms({
      msPorEnvio: 100,
      responder: (n) => (n === 1 ? { status: 200, cuerpo: ADVERTENCIA, sinSurtir: 5 } : { status: 200, cuerpo: EXITO }),
    });
    wms.cargar([ln("P1", "REMERAS", 40)]);
    const plan = planAwada([ln("P1", "REMERAS", 40)], 30);
    const t1 = await ejecutarOlasAwada(plan, wms.deps, { enviados: [], pausaSeg: 0, limiteMs: 50 });
    expect(t1.resultado).toBe("parcial");
    expect(wms.envios).toHaveLength(1);
    const t2 = await ejecutarOlasAwada(plan, wms.deps, { enviados: [], pausaSeg: 0, limiteMs: 50, progreso: t1.progreso });
    expect(t2.resultado).toBe("ok");
    expect(wms.envios.map(paquetesDe)).toEqual([["P1/REMERAS/T-1=30"], ["P1/REMERAS/T-1=10"]]);
    // Sin el faltante del tramo anterior, la ola 2 se habría visto "a medias" y no se mandaba.
    const sinPasar = crearWms({ msPorEnvio: 100, responder: (n) => (n === 1 ? { status: 200, cuerpo: ADVERTENCIA, sinSurtir: 5 } : { status: 200, cuerpo: EXITO }) });
    sinPasar.cargar([ln("P1", "REMERAS", 40)]);
    await ejecutarOlasAwada(plan, sinPasar.deps, { enviados: [], pausaSeg: 0, limiteMs: 50 });
    const r = await ejecutarOlasAwada(plan, sinPasar.deps, { enviados: [], pausaSeg: 0, limiteMs: 50 });
    expect(r.resultado).not.toBe("ok");
  });
});
