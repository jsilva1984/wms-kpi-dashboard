import { describe, expect, it } from "vitest";

import type { ClaveLinea, TipoGrt } from "@/schemas/planificacion/grt";

import {
  FALLAS_SEGUIDAS_PARA_CORTAR,
  aLineaWms,
  advertenciaDePlanGenerado,
  soloSinStock,
  desdeDelPlan,
  ejecutarPlan,
  esPendiente,
  esPendientePickeado,
  estaPlanificada,
  formularioDe,
  resultadoDe,
  subolasDe,
  type DepsEjecucion,
  type LineaWms,
  type PlanEjecutable,
} from "./grtEjecucion";
import type { LineaPlan } from "./grtReglas";

const EXITO = JSON.stringify({ resultado: "EXITO", mensajes: ["<b>PLAN GENERADO</b>"] });
const ERROR = JSON.stringify({ resultado: "ERROR", mensajes: ["No hay stock"] });
// ADVERTENCIA con "PLAN GENERADO": el WMS armó la ola pero avisa de SKU sin stock o con surtido parcial.
const ADVERTENCIA = JSON.stringify({
  resultado: "ADVERTENCIA",
  mensajes: [
    "<b>PLAN GENERADO</b>",
    "@El SKU V2711201%024 no puede surtirse porque no hay stock en el sector indicado",
    "@El SKU V2710461%026 se surtirá parcialmente. SOLICITADO: 3 | DISPONIBLE: 1",
  ],
});

// ADVERTENCIA sin plan generado y con solo faltantes de stock: no había nada para planificar (respuesta real del WMS).
const SIN_STOCK = JSON.stringify({
  resultado: "ADVERTENCIA",
  mensajes: [
    "@El SKU V2711251%95U no puede surtirse porque no hay stock en el sector indicado",
    "@El SKU V2708671%95U no puede surtirse porque no hay stock en el sector indicado",
  ],
});

const fila = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  nro_pedido: "P1",
  grupo: "REMERAS",
  tienda: "T-1",
  tipo_orden: "REP",
  estado_pedido: "OD_PENDIENTE",
  nombre: "26-10 - REP - P1",
  razon_social: "CHEEKY",
  unidades: 10,
  unidades_restantes: 6,
  punto_picking: "6",
  fecha_creacion: "2026-10-26",
  ...o,
});

/** aLineaWms de una fila que se sabe legible. */
const linea = (o: Record<string, unknown> = {}): LineaWms => {
  const l = aLineaWms(fila(o));
  if (!l) throw new Error("fila ilegible");
  return l;
};

// ---------------------------------------------------------------------------------------------
// WMS falso
// ---------------------------------------------------------------------------------------------

type Respuesta = { status: number; cuerpo: string; planifica?: boolean };

/**
 * Guarda el estado de cada línea y responde a cada envío según `responder(numeroDeEnvio, formulario)`. Un EXITO deja
 * planificadas las líneas que viajan en el formulario, salvo planifica: false. `esperar` resuelve al instante.
 */
function crearWms(opciones: { responder?: (n: number, form: URLSearchParams) => Respuesta; caida?: boolean; sugeridos?: number[] } = {}) {
  const estado = new Map<string, LineaWms>();
  const clave = (l: ClaveLinea) => `${l.pedido}|${l.grupo}|${l.tienda}`;
  const envios: URLSearchParams[] = [];
  const esperas: number[] = [];
  const lecturas: { desde: string | null; tipo: TipoGrt }[] = [];
  let pedidosDeSugeridos = 0;

  const marcar = (lineas: ClaveLinea[], valor: string, tipo: TipoGrt = "REP") => {
    for (const l of lineas) {
      estado.set(clave(l), {
        pedido: l.pedido,
        grupo: l.grupo,
        tienda: l.tienda,
        tipoOrden: tipo,
        estado: valor,
        nombrePedido: null,
        seller: "CHEEKY",
        uni: 5,
        uniPend: valor === "OD_PENDIENTE" ? 5 : 0,
        fecha: null,
        puntoPicking: "5",
        retira: null,
      });
    }
  };

  const deps: DepsEjecucion = {
    esperar: async (ms) => {
      esperas.push(ms);
    },
    estadoLineas: async (desde, tipo) => {
      lecturas.push({ desde, tipo });
      if (opciones.caida) throw new TypeError("fetch failed");
      return [...estado.values()].map((l) => ({ ...l }));
    },
    sectoresSugeridos: async () => {
      pedidosDeSugeridos++;
      return opciones.sugeridos ?? [3];
    },
    enviar: async (form) => {
      envios.push(form);
      const r = opciones.responder ? opciones.responder(envios.length, form) : { status: 200, cuerpo: EXITO };
      if (r.planifica !== false && resultadoDe(r.cuerpo) === "EXITO") {
        for (let i = 0; form.has(`paquetes[${i}].nro_pedido`); i++) {
          const k = `${form.get(`paquetes[${i}].nro_pedido`)}|${form.get(`paquetes[${i}].grupo`)}|${form.get(`paquetes[${i}].tienda`)}`;
          const l = estado.get(k);
          if (l) estado.set(k, { ...l, estado: "OD_PLANIFICADA", uniPend: 0 });
        }
      }
      return { status: r.status, cuerpo: r.cuerpo };
    },
  };
  return { estado, envios, esperas, lecturas, marcar, deps, sugeridosPedidos: () => pedidosDeSugeridos };
}

const lineasDe = (form: URLSearchParams): string[] => {
  const salida: string[] = [];
  for (let i = 0; form.has(`paquetes[${i}].nro_pedido`); i++) salida.push(`${form.get(`paquetes[${i}].grupo`)}/${form.get(`paquetes[${i}].tienda`)}`);
  return salida;
};

const lp = (pedido: string, grupo: string, tienda: string, subola: string = grupo, fecha: string | null = null): LineaPlan => ({ pedido, grupo, tienda, subola, fecha });

// Un plan de una marca con dos subolas (REMERAS y BUZOS) en dos tiendas: 4 líneas, 2 envíos.
const planDe = (n: number, o: Partial<PlanEjecutable> = {}): PlanEjecutable => ({
  nombre: `CHEEKY REP 02/11 · ${n}`,
  nombreCalPerf: null,
  unaSolaOla: false,
  tipo: "REP",
  sectorIds: [3],
  pickerId: null,
  lineas: [lp(`P${n}`, "REMERAS", "T-1"), lp(`P${n}`, "REMERAS", "T-2"), lp(`P${n}`, "BUZOS", "T-1"), lp(`P${n}`, "BUZOS", "T-2")],
  ...o,
});

// Plan con todas las líneas en la ola TODOS (lo que asigna el cierre con "una sola ola").
const todasJuntas = (plan: PlanEjecutable): PlanEjecutable => ({ ...plan, unaSolaOla: true, lineas: plan.lineas.map((l) => ({ ...l, subola: "TODOS" })) });

const correr = (plan: PlanEjecutable, deps: DepsEjecucion, o: { enviados?: ("ok" | "error")[]; pausaSeg?: number } = {}) =>
  ejecutarPlan(plan, deps, { enviados: o.enviados ?? [], pausaSeg: o.pausaSeg ?? 0 });

// ---------------------------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------------------------

describe("aLineaWms y esPendiente", () => {
  it("solo Reposición/B2B con pedido pendiente y unidades sin planificar", () => {
    const l = linea();
    expect(l).toEqual({
      pedido: "P1",
      grupo: "REMERAS",
      tienda: "T-1",
      tipoOrden: "REP",
      estado: "OD_PENDIENTE",
      nombrePedido: "26-10 - REP - P1",
      seller: "CHEEKY",
      uni: 10,
      uniPend: 6,
      fecha: "2026-10-26",
      puntoPicking: "6",
      retira: null,
    });
    expect(esPendiente(l)).toBe(true);
    expect(esPendiente(linea({ tipo_orden: "B2B" }))).toBe(true);
    expect(esPendiente(linea({ tipo_orden: "ECOM" }))).toBe(false);
    expect(esPendiente(linea({ tipo_orden: null }))).toBe(false);
    expect(esPendiente(linea({ estado_pedido: "OD_PLANIFICADA" }))).toBe(false);
    expect(esPendiente(linea({ unidades_restantes: 0 }))).toBe(false);
  });

  it("unidades: número o texto numérico redondeado; vacío es 0; basura descarta la línea", () => {
    expect(linea({ unidades_restantes: "6" }).uniPend).toBe(6);
    expect(linea({ unidades_restantes: " 6,4 " }).uniPend).toBe(6);
    expect(linea({ unidades_restantes: 5.6 }).uniPend).toBe(6);
    for (const vacio of [null, undefined, "", "  "]) expect(linea({ unidades_restantes: vacio }).uniPend, String(vacio)).toBe(0);
    expect(esPendiente(linea({ unidades_restantes: null }))).toBe(false);
    for (const basura of ["abc", Number.NaN, Number.POSITIVE_INFINITY, {}, true]) {
      expect(aLineaWms(fila({ unidades_restantes: basura })), String(basura)).toBeNull();
      expect(aLineaWms(fila({ unidades: basura })), String(basura)).toBeNull();
    }
  });

  it("'Es retira?' del WMS (1 retira, 0 transporte, vacío sin dato)", () => {
    const casos: [unknown, boolean | null][] = [
      [1, true],
      ["1", true],
      [0, false],
      ["0", false],
      [null, null],
      [undefined, null],
      ["", null],
      ["SI", null],
      [2, null],
    ];
    for (const [crudo, esperado] of casos) expect(linea({ retira_cliente: crudo }).retira, String(crudo)).toBe(esperado);
  });

  it("descarta filas sin pedido, grupo o tienda", () => {
    expect(aLineaWms(fila({ nro_pedido: " " }))).toBeNull();
    expect(aLineaWms(fila({ grupo: null }))).toBeNull();
    expect(aLineaWms(fila({ tienda: undefined }))).toBeNull();
  });

  it("la fecha sale de fecha_creacion o, si falta, de fecha_creacion_str (dd/mm/yyyy)", () => {
    expect(linea({ fecha_creacion: "2026-10-26T10:00:00" }).fecha).toBe("2026-10-26");
    expect(linea({ fecha_creacion: null, fecha_creacion_str: "5/9/2026 10:11:12" }).fecha).toBe("2026-09-05");
    expect(linea({ fecha_creacion: null, fecha_creacion_str: "ayer" }).fecha).toBeNull();
    expect(linea({ fecha_creacion: undefined }).fecha).toBeNull();
  });

  it("VIDRIERA, MATERIALES EMPAQUE, PACKAGING y PROMOCION (bolsas) se leen como pendientes pero nunca en Pickeados", () => {
    for (const grupo of ["PACKAGING", "packaging", " Packaging ", "VIDRIERA", "MATERIALES EMPAQUE", "Materiales Empaque", "PROMOCION"]) {
      expect(esPendiente(linea({ grupo })), grupo).toBe(true);
      expect(esPendientePickeado(linea({ grupo, estado: "OD_PICKEADA" })), grupo).toBe(false);
    }
    for (const grupo of ["ACCESORIOS", "SHOES", "EMPAQUE", "DECO"]) expect(esPendiente(linea({ grupo })), grupo).toBe(true);
  });

  it("solo se planifica en OD_PENDIENTE: cualquier otro estado no se lee como pendiente", () => {
    expect(esPendiente(linea({ estado_pedido: "OD_PENDIENTE" }))).toBe(true);
    for (const estado of ["OD_PLANIFICADA", "OD_PICKEADA_PARCIAL", "OD_PICKEADA", "OD_EN_SEPARACION", "OD_SEPARADA", "OD_CARGA_CAMION", "OD_DESPACHADO", "OD_CANCELADA", "OD_TERMINADO", "od_pendiente", "", null, undefined]) {
      expect(esPendiente(linea({ estado_pedido: estado })), String(estado)).toBe(false);
    }
  });

  it("estaPlanificada: fuera de OD_PENDIENTE o sin unidades pendientes", () => {
    expect(estaPlanificada({ estado: "OD_PENDIENTE", uniPend: 3 })).toBe(false);
    expect(estaPlanificada({ estado: "OD_PENDIENTE", uniPend: 0 })).toBe(true);
    expect(estaPlanificada({ estado: "OD_PLANIFICADA", uniPend: 3 })).toBe(true);
    expect(estaPlanificada({ estado: null, uniPend: 3 })).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Piezas de la ejecución
// ---------------------------------------------------------------------------------------------

describe("formularioDe, subolasDe y desdeDelPlan", () => {
  it("formularioDe: repite sectores, manda tipo_orden único y el punto de picking de cada línea, en el orden de la ventana", () => {
    const plan = planDe(1);
    const lineas = plan.lineas.map((l, i) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda, puntoPicking: String(i + 1) }));
    const p = formularioDe({ nombre: plan.nombre, tipo: "REP", lineas }, [3, 4], 9);
    expect(p.get("type")).toBe("OLA");
    expect(p.get("nombre")).toBe("CHEEKY REP 02/11 · 1");
    expect(p.getAll("sectores")).toEqual(["3", "4"]);
    expect(p.get("picker")).toBe("9");
    expect(p.get("tipo_orden")).toBe("REP");
    expect(p.get("paquetes[0].nro_pedido")).toBe("P1");
    expect(p.get("paquetes[3].grupo")).toBe("BUZOS");
    expect([0, 1, 2, 3].map((i) => p.get(`paquetes[${i}].punto_picking`))).toEqual(["1", "2", "3", "4"]);
    expect([...p.keys()].slice(0, 4)).toEqual(["type", "nombre", "sectores", "sectores"]);
    expect([...p.keys()].at(-1)).toBe("tipo_orden");
    // Sin picker, el campo no se envía.
    expect(formularioDe({ nombre: "X", tipo: "B2B", lineas }, [3], null).has("picker")).toBe(false);
  });

  it("subolasDe separa por subola en orden alfabético y CAL/PERF junta grupos distintos", () => {
    const s = subolasDe({
      lineas: [lp("A", "SHOES", "T-1", "CAL/PERF"), lp("B", "ACCESORIOS", "T-2", "CAL/PERF"), lp("C", "BUZOS", "T-1"), lp("D", "ACCESORIOS", "T-1", "")],
    });
    // Una línea sin subola va por su grupo.
    expect(s.map((x) => [x.subola, x.lineas.length])).toEqual([
      ["ACCESORIOS", 1],
      ["BUZOS", 1],
      ["CAL/PERF", 2],
    ]);
  });

  it("subolasDe agrupa por la ola asignada al cerrar: con una sola ola, todo en TODOS", () => {
    const s = subolasDe(todasJuntas(planDe(1)));
    expect(s).toHaveLength(1);
    expect(s[0].subola).toBe("TODOS");
    expect(s[0].lineas).toHaveLength(4);
    expect(subolasDe(planDe(1))).toHaveLength(2);
  });

  it("desdeDelPlan: el día anterior al pedido más viejo; sin fecha en alguna línea, null", () => {
    const conFechas = (fechas: (string | null)[]) => ({ lineas: fechas.map((fecha) => ({ fecha })) });
    expect(desdeDelPlan(conFechas(["2026-10-30", "2026-10-28", "2026-11-01"]))).toBe("2026-10-27");
    expect(desdeDelPlan(conFechas(["2026-11-01"]))).toBe("2026-10-31");
    expect(desdeDelPlan(conFechas(["2026-10-30", null]))).toBeNull();
    expect(desdeDelPlan(conFechas(["30/10/2026"]))).toBeNull();
    expect(desdeDelPlan(conFechas([]))).toBeNull();
  });

  it("resultadoDe lee el resultado del JSON del WMS; lo que no es JSON es null", () => {
    expect(resultadoDe(EXITO)).toBe("EXITO");
    expect(resultadoDe(ERROR)).toBe("ERROR");
    for (const roto of ["<html>Bad gateway</html>", "", "null", "{}", "[]", JSON.stringify({ resultado: 5 })]) expect(resultadoDe(roto), roto).toBeNull();
  });

  it("advertenciaDePlanGenerado: devuelve los avisos sin etiquetas y solo si el plan se generó", () => {
    expect(advertenciaDePlanGenerado(ADVERTENCIA)).toEqual([
      "El SKU V2711201%024 no puede surtirse porque no hay stock en el sector indicado",
      "El SKU V2710461%026 se surtirá parcialmente. SOLICITADO: 3 | DISPONIBLE: 1",
    ]);
    expect(advertenciaDePlanGenerado(JSON.stringify({ resultado: "ADVERTENCIA", mensajes: ["<b>PLAN GENERADO</b>"] }))).toEqual([]);
    expect(advertenciaDePlanGenerado(JSON.stringify({ resultado: "ADVERTENCIA", mensajes: ["Revisá los datos"] }))).toBeNull();
    expect(advertenciaDePlanGenerado(EXITO)).toBeNull();
    expect(advertenciaDePlanGenerado(ERROR)).toBeNull();
    for (const roto of ["no es json", "", "null", "{}", JSON.stringify({ resultado: "ADVERTENCIA" }), JSON.stringify({ resultado: "ADVERTENCIA", mensajes: "PLAN GENERADO" })]) {
      expect(advertenciaDePlanGenerado(roto), roto).toBeNull();
    }
  });

  it("soloSinStock: ADVERTENCIA de solo 'no hay stock en el sector indicado' (sin plan generado)", () => {
    expect(FALLAS_SEGUIDAS_PARA_CORTAR).toBe(3);
    expect(soloSinStock(SIN_STOCK)).toEqual([
      "El SKU V2711251%95U no puede surtirse porque no hay stock en el sector indicado",
      "El SKU V2708671%95U no puede surtirse porque no hay stock en el sector indicado",
    ]);
    // Con PLAN GENERADO es una ADVERTENCIA con plan (advertenciaDePlanGenerado), no "sin stock".
    expect(soloSinStock(ADVERTENCIA)).toBeNull();
    // Cualquier otro mensaje en la ADVERTENCIA la vuelve una falla.
    const mezcla = JSON.stringify({ resultado: "ADVERTENCIA", mensajes: ["@El SKU X no puede surtirse porque no hay stock en el sector indicado", "Faltan datos"] });
    for (const otro of [EXITO, ERROR, mezcla, "no es json", "{}", JSON.stringify({ resultado: "ADVERTENCIA", mensajes: [] })]) {
      expect(soloSinStock(otro), otro).toBeNull();
    }
  });

  it("soloSinStock: ERROR 'no se encontraron unidades disponibles' también es sin stock (respuesta real del 22/12/2026)", () => {
    const real = JSON.stringify({
      resultado: "ERROR",
      mensajes: [
        "@Error al guardar planificación de picking: @Error al guardar planificacion de picking: No se han podido planificar los paquetes, no se encontraron unidades disponibles",
      ],
    });
    expect(soloSinStock(real)).toEqual(["No se encontraron unidades disponibles (sin stock)"]);
    // Otro ERROR (o uno que mezcla) sigue siendo una falla.
    const mezcla = JSON.stringify({ resultado: "ERROR", mensajes: ["no se encontraron unidades disponibles", "Sector inexistente"] });
    for (const otro of [ERROR, mezcla, JSON.stringify({ resultado: "ERROR", mensajes: [] })]) expect(soloSinStock(otro), otro).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
// ejecutarPlan
// ---------------------------------------------------------------------------------------------

describe("ejecutarPlan", () => {
  it("un plan sale bien: una ola por subola, todas con el nombre del plan, con las tiendas mezcladas", async () => {
    const wms = crearWms();
    const plan = planDe(1, { pickerId: 9 });
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { pausaSeg: 5, enviados });
    expect(r).toMatchObject({ resultado: "ok", mensaje: "EXITO en 2 olas", envios: 2 });
    expect(r.planificadas).toHaveLength(4);
    expect(r.planificadas[0]).toEqual({ pedido: "P1", grupo: "BUZOS", tienda: "T-1" });
    expect(enviados).toEqual(["ok", "ok"]);
    expect(wms.envios.map((e) => e.get("nombre"))).toEqual(["CHEEKY REP 02/11 · 1", "CHEEKY REP 02/11 · 1"]);
    // BUZOS va antes que REMERAS (orden alfabético) y cada ola lleva las dos tiendas.
    expect(lineasDe(wms.envios[0])).toEqual(["BUZOS/T-1", "BUZOS/T-2"]);
    expect(lineasDe(wms.envios[1])).toEqual(["REMERAS/T-1", "REMERAS/T-2"]);
    expect(wms.envios.every((e) => e.getAll("sectores").join() === "3" && e.get("picker") === "9")).toBe(true);
    // Pausa de 5 s entre un envío y el siguiente (una sola vez) y la espera de asentado antes de verificar.
    expect(wms.esperas).toEqual([5000, 1500]);
    // Se lee la grilla dos veces (antes y después) y solo del tipo del plan.
    expect(wms.lecturas).toEqual([
      { desde: null, tipo: "REP" },
      { desde: null, tipo: "REP" },
    ]);
    expect(wms.sugeridosPedidos()).toBe(0);
  });

  it("cada línea viaja con el punto de picking que el WMS muestra hoy", async () => {
    const wms = crearWms();
    const plan = planDe(1, { lineas: [lp("P1", "REMERAS", "T-1"), lp("P1", "REMERAS", "T-2")] });
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    await correr(plan, wms.deps);
    expect([wms.envios[0].get("paquetes[0].punto_picking"), wms.envios[0].get("paquetes[1].punto_picking")]).toEqual(["5", "5"]);
  });

  it("una subola con una línea sin punto de picking en el WMS no se envía y el plan queda con error", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const k = "P1|BUZOS|T-2";
    const l = wms.estado.get(k);
    if (l) wms.estado.set(k, { ...l, puntoPicking: null });
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/BUZOS: 1 línea\(s\) sin punto de picking en el WMS, no se envió/);
    expect(wms.envios).toHaveLength(1); // solo REMERAS
  });

  it("sin sector elegido usa los que sugiere el WMS; si no sugiere ninguno no se envía", async () => {
    const wms = crearWms({ sugeridos: [7, 8] });
    const plan = planDe(1, { sectorIds: null });
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("ok");
    expect(wms.sugeridosPedidos()).toBe(1);
    expect(wms.envios.every((e) => e.getAll("sectores").join() === "7,8")).toBe(true);

    const vacio = crearWms({ sugeridos: [] });
    vacio.marcar(plan.lineas, "OD_PENDIENTE");
    const r2 = await correr(plan, vacio.deps);
    expect(r2).toMatchObject({ resultado: "error", envios: 0 });
    expect(r2.mensaje).toMatch(/El WMS no sugirió un sector/);
    expect(vacio.envios).toHaveLength(0);
  });

  it("si leer los sectores sugeridos falla no se envía", async () => {
    const wms = crearWms();
    const plan = planDe(1, { sectorIds: null });
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    wms.deps.sectoresSugeridos = async () => {
      throw new Error("almacen/sectores_prioridad_picking respondió 500");
    };
    const r = await correr(plan, wms.deps);
    expect(r).toMatchObject({ resultado: "error", envios: 0 });
    expect(r.mensaje).toMatch(/respondió 500 No se envió el plan\./);
    expect(wms.envios).toHaveLength(0);
  });

  it("un plan cuyas líneas ya no están en OD_PENDIENTE no se envía aunque conserven unidades", async () => {
    for (const estado of ["OD_PLANIFICADA", "OD_CANCELADA", "OD_PICKEADA"]) {
      const wms = crearWms();
      const plan = planDe(1);
      wms.marcar(plan.lineas, estado);
      for (const [k, l] of wms.estado) wms.estado.set(k, { ...l, uniPend: 5 });
      const r = await correr(plan, wms.deps);
      expect(r.resultado, estado).toBe("omitida");
      expect(wms.envios, estado).toHaveLength(0);
    }
  });

  it("la ola de CAL/PERF se manda con su propio nombre y las demás con el del plan", async () => {
    const wms = crearWms();
    const lineas = [lp("P1", "SHOES", "T-1", "CAL/PERF"), lp("P2", "ACCESORIOS", "T-2", "CAL/PERF"), lp("P1", "BUZOS", "T-1"), lp("P1", "REMERAS", "T-2")];
    const plan = planDe(1, { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK", lineas });
    wms.marcar(lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("ok");
    const porNombre = Object.fromEntries(wms.envios.map((e) => [e.get("paquetes[0].grupo"), e.get("nombre")]));
    // BUZOS y REMERAS salen con "MIE CHK"; CAL/PERF (SHOES + ACCESORIOS en una sola ola) con "MIE C/P CHK".
    expect(porNombre).toEqual({ BUZOS: "MIE CHK", REMERAS: "MIE CHK", SHOES: "MIE C/P CHK" });
    expect(lineasDe(wms.envios[1])).toEqual(["SHOES/T-1", "ACCESORIOS/T-2"]);
    expect(wms.envios).toHaveLength(3);
  });

  it("una sola ola: todos los grupos van en un único envío con el nombre del plan, y se verifica igual", async () => {
    const wms = crearWms();
    const lineas = [lp("P1", "SHOES", "T-1", "CAL/PERF"), lp("P2", "ACCESORIOS", "T-2", "CAL/PERF"), lp("P1", "BUZOS", "T-1"), lp("P1", "REMERAS", "T-2")].map((l) => ({ ...l, subola: "TODOS" }));
    const plan = planDe(1, { nombre: "MIE CHK", nombreCalPerf: "MIE C/P CHK", unaSolaOla: true, lineas });
    wms.marcar(lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps, { pausaSeg: 1 });
    expect(r).toMatchObject({ resultado: "ok", mensaje: "EXITO en 1 ola", envios: 1 });
    expect(r.planificadas).toHaveLength(4);
    expect(wms.envios).toHaveLength(1);
    // El nombre es el del plan aunque tenga nombre propio para CAL/PERF: no hay ola aparte.
    expect(wms.envios[0].get("nombre")).toBe("MIE CHK");
    expect(lineasDe(wms.envios[0])).toEqual(["SHOES/T-1", "ACCESORIOS/T-2", "BUZOS/T-1", "REMERAS/T-2"]);
    expect(wms.lecturas).toHaveLength(2);
    // Un solo envío: no hay pausa entre olas.
    expect(wms.esperas).toEqual([1500]);
  });

  it("una sola ola: si el WMS la rechaza el plan queda con error y no se da nada por planificado", async () => {
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: ERROR, planifica: false }) });
    const plan = todasJuntas(planDe(1));
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/TODOS: el WMS respondió ERROR \(HTTP 200\)/);
    expect(r.planificadas).toHaveLength(0);
    expect(wms.envios).toHaveLength(1);
  });

  it("si todas las líneas ya estaban planificadas el plan se omite sin enviar", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PLANIFICADA");
    const r = await correr(plan, wms.deps);
    expect(r).toMatchObject({ resultado: "omitida", envios: 0 });
    expect(r.mensaje).toBe("BUZOS: ya estaba planificada | REMERAS: ya estaba planificada");
    expect(r.planificadas).toHaveLength(4);
    expect(wms.envios).toHaveLength(0);
  });

  it("reintento a mitad de plan: saltea las subolas ya planificadas y envía solo las que faltan", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    wms.marcar(plan.lineas.filter((l) => l.subola === "BUZOS"), "OD_PLANIFICADA");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("ok");
    expect(r.mensaje).toBe("EXITO en 1 ola (1 ya estaban planificadas)");
    expect(r.planificadas).toHaveLength(4);
    expect(wms.envios).toHaveLength(1);
    expect(lineasDe(wms.envios[0])).toEqual(["REMERAS/T-1", "REMERAS/T-2"]);
  });

  it("una subola con líneas mezcladas (algunas planificadas, otras pendientes) no se envía y el plan queda con error", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    wms.marcar([plan.lineas[0]], "OD_PLANIFICADA");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/REMERAS: mezcla líneas ya planificadas con pendientes, no se envió/);
    expect(wms.envios).toHaveLength(1); // solo BUZOS
    expect(lineasDe(wms.envios[0])).toEqual(["BUZOS/T-1", "BUZOS/T-2"]);
  });

  it("si el WMS no muestra una línea el plan se omite", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas.slice(0, 3), "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r).toMatchObject({ resultado: "omitida", envios: 0, planificadas: [] });
    expect(r.mensaje).toBe("No encontré en el WMS 1 de las líneas del plan (P1 · BUZOS): no se envió.");
    expect(wms.envios).toHaveLength(0);
  });

  it("un plan con líneas de otro tipo en el WMS no se envía", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE", "B2B");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("omitida");
    expect(r.mensaje).toBe("Las líneas del plan no son todas REP en el WMS (B2B): no se envió.");
    expect(wms.envios).toHaveLength(0);
  });

  it("una subola falla y la otra sale: el plan queda con error pero informa lo planificado", async () => {
    const wms = crearWms({ responder: (n) => (n === 1 ? { status: 200, cuerpo: ERROR, planifica: false } : { status: 200, cuerpo: EXITO }) });
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/BUZOS: el WMS respondió ERROR/);
    expect(r.mensaje).toMatch(/REMERAS: EXITO/);
    expect(r.planificadas.map((l) => l.grupo)).toEqual(["REMERAS", "REMERAS"]);
    expect(r.envios).toBe(2);
    expect(enviados).toEqual(["error", "ok"]);
  });

  it("EXITO pero las líneas siguen pendientes: error, no se da por planificado", async () => {
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: EXITO, planifica: false }) });
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/el WMS respondió EXITO pero las líneas no figuran planificadas/);
    expect(r.planificadas).toHaveLength(0);
  });

  it("respuesta que no es JSON o envío que falla: error con el motivo", async () => {
    const plan = planDe(1);
    const html = crearWms({ responder: () => ({ status: 502, cuerpo: "<html>Bad gateway</html>", planifica: false }) });
    html.marcar(plan.lineas, "OD_PENDIENTE");
    const r1 = await correr(plan, html.deps);
    expect(r1.resultado).toBe("error");
    expect(r1.mensaje).toMatch(/el WMS respondió algo inesperado \(HTTP 502\): <html>Bad gateway<\/html>/);

    const cae = crearWms();
    cae.marcar(plan.lineas, "OD_PENDIENTE");
    cae.deps.enviar = async () => {
      throw new TypeError("fetch failed");
    };
    const enviados: ("ok" | "error")[] = [];
    const r2 = await correr(plan, cae.deps, { enviados });
    expect(r2.resultado).toBe("error");
    expect(r2.mensaje).toMatch(/el envío falló \(fetch failed\)/);
    expect(enviados).toEqual(["error", "error"]);
  });

  it("caída de red al verificar antes: error sin enviar", async () => {
    const wms = crearWms({ caida: true });
    const r = await correr(planDe(1), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envios: 0 });
    expect(r.mensaje).toBe("No pude verificar el estado de los pedidos en el WMS (fetch failed): no se envió el plan.");
    expect(wms.envios).toHaveLength(0);
  });

  it("caída de red al verificar después de los envíos: avisa cuántas olas se enviaron y que se revise el WMS", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    let llamadas = 0;
    const original = wms.deps.estadoLineas;
    wms.deps.estadoLineas = async (desde, tipo) => {
      llamadas++;
      if (llamadas === 2) throw new TypeError("fetch failed");
      return original(desde, tipo);
    };
    const r = await correr(plan, wms.deps);
    expect(r).toMatchObject({ resultado: "error", envios: 2 });
    expect(wms.envios).toHaveLength(2);
    expect(r.mensaje).toMatch(/se enviaron 2 olas pero no pude verificar el resultado/);
    expect(r.mensaje).toMatch(/revisá en el WMS antes de repetir/);
  });

  it("se lee la grilla del WMS dos veces por plan (antes y después), sin importar cuántas olas lleva", async () => {
    const wms = crearWms();
    const lineas = ["A", "B", "C", "D", "E", "F"].map((g) => lp("P1", g, "T-1"));
    const plan = planDe(1, { lineas });
    wms.marcar(lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("ok");
    expect(wms.envios).toHaveLength(6);
    expect(wms.lecturas).toHaveLength(2);
  });

  it("la verificación lee desde el día anterior al pedido más viejo del plan; sin fecha en alguna línea lee el período completo", async () => {
    const conFecha = (fechas: (string | null)[]) => planDe(1, { lineas: fechas.map((f, i) => lp("P1", `G${i}`, "T-1", `G${i}`, f)) });
    const desdes = async (plan: PlanEjecutable) => {
      const wms = crearWms();
      wms.marcar(plan.lineas, "OD_PENDIENTE");
      await correr(plan, wms.deps);
      return wms.lecturas.map((x) => x.desde);
    };
    expect(await desdes(conFecha(["2026-10-30", "2026-10-28", "2026-11-01"]))).toEqual(["2026-10-27", "2026-10-27"]);
    expect(await desdes(conFecha(["2026-10-30", null]))).toEqual([null, null]);
    // El primero de mes cruza de mes sin romper la fecha.
    expect(await desdes(conFecha(["2026-11-01"]))).toEqual(["2026-10-31", "2026-10-31"]);
  });

  it("si la ventana por fecha no trae alguna línea se relee el período completo antes de omitir el plan", async () => {
    const plan = planDe(1, { lineas: planDe(1).lineas.map((l) => ({ ...l, fecha: "2026-10-30" })) });
    const wms = crearWms();
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const original = wms.deps.estadoLineas;
    const pedidos: (string | null)[] = [];
    wms.deps.estadoLineas = async (desde, tipo) => {
      pedidos.push(desde);
      // La ventana corta devuelve de menos (una fecha mal guardada); el período completo trae todo.
      const todo = await original(desde, tipo);
      return desde ? todo.slice(0, 2) : todo;
    };
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("ok");
    expect(pedidos).toEqual(["2026-10-29", null, "2026-10-29", null]);
    expect(wms.envios).toHaveLength(2);
  });

  it("el plan solo se omite como inexistente si la línea falta también en el período completo", async () => {
    const plan = planDe(1, { lineas: planDe(1).lineas.map((l) => ({ ...l, fecha: "2026-10-30" })) });
    const wms = crearWms();
    wms.marcar(plan.lineas.slice(0, 3), "OD_PENDIENTE");
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("omitida");
    expect(r.mensaje).toMatch(/No encontré en el WMS 1 de las líneas/);
    expect(wms.lecturas.map((x) => x.desde)).toEqual(["2026-10-29", null]);
    expect(wms.envios).toHaveLength(0);
  });

  it("la verificación de un plan lee solo el tipo del plan", async () => {
    for (const tipo of ["B2B", "REP"] as const) {
      const wms = crearWms();
      const plan = planDe(1, { tipo });
      wms.marcar(plan.lineas, "OD_PENDIENTE", tipo);
      const r = await correr(plan, wms.deps);
      expect(r.resultado, tipo).toBe("ok");
      expect(wms.lecturas.map((x) => x.tipo), tipo).toEqual([tipo, tipo]);
      expect(wms.envios[0].get("tipo_orden"), tipo).toBe(tipo);
    }
  });

  it("un plan nunca se corta a la mitad: con todas las olas en error se envían igual las 5", async () => {
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: ERROR, planifica: false }) });
    const lineas = ["A", "B", "C", "D", "E"].map((g) => lp("P1", g, "T-1"));
    const plan = planDe(1, { lineas });
    wms.marcar(lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(wms.envios).toHaveLength(5);
    expect(r.mensaje).not.toMatch(/se cortó/);
    expect(enviados).toEqual(["error", "error", "error", "error", "error"]);
  });

  it("aunque la corrida venga con tres fallas seguidas, el plan que se tomó se envía entero", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps, { enviados: ["error", "error", "error"] });
    expect(r).toMatchObject({ resultado: "ok", envios: 2 });
    expect(wms.envios).toHaveLength(2);
  });

  it("una ola sin stock (ADVERTENCIA de solo faltantes) no es error: el plan queda 'sin_stock' y la otra ola se planifica", async () => {
    // Envío 1 (BUZOS) sin stock: el WMS no planifica nada. Envío 2 (REMERAS) EXITO.
    const wms = crearWms({ responder: (n) => (n === 1 ? { status: 200, cuerpo: SIN_STOCK, planifica: false } : { status: 200, cuerpo: EXITO }) });
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados });
    expect(r.resultado).toBe("sin_stock");
    expect(r.envios).toBe(2);
    expect(r.mensaje).toMatch(/^EXITO en 1 ola · Sin stock en 1 ola \(quedan pendientes en el WMS\): BUZOS: El SKU V2711251%95U/);
    // Las líneas sin stock siguen pendientes (vuelven al árbol); las de REMERAS quedan planificadas.
    expect(r.planificadas.map((c) => c.grupo).sort()).toEqual(["REMERAS", "REMERAS"]);
    // No cuenta como falla para cortar la corrida.
    expect(enviados).toEqual(["ok", "ok"]);
  });

  it("todo sin stock: 'sin_stock' sin líneas planificadas", async () => {
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: SIN_STOCK, planifica: false }) });
    const plan = planDe(1, { lineas: [lp("P1", "ACCESORIOS", "9983", "RESTO")] });
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const r = await correr(plan, wms.deps, { enviados: [] });
    expect(r).toMatchObject({ resultado: "sin_stock", envios: 1, planificadas: [] });
    expect(r.mensaje).toMatch(/^Sin stock en 1 ola \(quedan pendientes en el WMS\): RESTO: /);
  });

  it("una ADVERTENCIA con plan generado cuenta como planificado aunque queden unidades sin surtir, e informa los avisos", async () => {
    // planifica: false → el WMS deja las líneas con unidades sin surtir: siguen pendientes.
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: ADVERTENCIA, planifica: false }) });
    const plan = planDe(1);
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados });
    expect(r).toMatchObject({ resultado: "ok", envios: 2 });
    expect(r.planificadas).toHaveLength(4);
    expect(r.mensaje).toMatch(/^EXITO en 2 olas · con avisos del WMS \(SKU sin stock o con surtido parcial\): BUZOS: /);
    expect(r.mensaje).toMatch(/no puede surtirse porque no hay stock/);
    // No cuenta como falla para cortar la corrida.
    expect(enviados).toEqual(["ok", "ok"]);
  });

  it("una ADVERTENCIA sin plan generado sigue siendo una falla", async () => {
    const sinPlan = JSON.stringify({ resultado: "ADVERTENCIA", mensajes: ["Faltan datos del pedido"] });
    const wms = crearWms({ responder: () => ({ status: 200, cuerpo: sinPlan, planifica: false }) });
    const plan = todasJuntas(planDe(1));
    wms.marcar(plan.lineas, "OD_PENDIENTE");
    const enviados: ("ok" | "error")[] = [];
    const r = await correr(plan, wms.deps, { enviados });
    expect(r.resultado).toBe("error");
    expect(r.mensaje).toMatch(/el WMS respondió ADVERTENCIA/);
    expect(r.planificadas).toHaveLength(0);
    expect(enviados).toEqual(["error"]);
  });
});

describe("esPendientePickeado (AWADA modo Pickeados)", () => {
  it("pedidos en OD_PICKEADA u OD_PLANIFICADA con unidades sin planificar; nunca OD_PENDIENTE ni OD_TERMINADO", () => {
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PICKEADA" }))).toBe(true);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PLANIFICADA" }))).toBe(true);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PENDIENTE" }))).toBe(false);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_TERMINADO" }))).toBe(false);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PICKEADA", unidades_restantes: 0 }))).toBe(false);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PICKEADA", grupo: "PACKAGING" }))).toBe(false);
    expect(esPendientePickeado(linea({ estado_pedido: "OD_PICKEADA", tipo_orden: "ECOM" }))).toBe(false);
  });
});

describe("ejecutarPlan en modo Pickeados (otras marcas)", () => {
  const pickear = (wms: ReturnType<typeof crearWms>, lineas: ClaveLinea[], uniPend = 2) => {
    wms.marcar(lineas, "OD_PICKEADA");
    for (const l of lineas) {
      const k = `${l.pedido}|${l.grupo}|${l.tienda}`;
      const v = wms.estado.get(k);
      if (v) wms.estado.set(k, { ...v, uniPend, puntoPicking: String(uniPend) });
    }
  };

  it("planifica las unidades que le quedan a pedidos en OD_PICKEADA y confirma por las unidades, no por el estado", async () => {
    const wms = crearWms();
    const plan = { ...planDe(1), pickeados: true };
    pickear(wms, plan.lineas);
    const r = await correr(plan, wms.deps);
    expect(r).toMatchObject({ resultado: "ok", envios: 2 });
    expect(r.planificadas).toHaveLength(4);
    expect(wms.envios.every((e) => e.get("paquetes[0].punto_picking") === "2")).toBe(true);
    // Las olas de Pickeados terminan en PEND.
    expect(wms.envios.map((e) => e.get("nombre"))).toEqual(["CHEEKY REP 02/11 · 1 PEND", "CHEEKY REP 02/11 · 1 PEND"]);
  });

  it("sin el modo Pickeados, un pedido en OD_PICKEADA se toma como ya planificado (no se envía)", async () => {
    const wms = crearWms();
    const plan = planDe(1);
    pickear(wms, plan.lineas);
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("omitida");
    expect(wms.envios).toHaveLength(0);
  });

  it("en Pickeados, una línea sin unidades restantes o de un pedido OD_TERMINADO ya no se envía", async () => {
    const wms = crearWms();
    const plan = { ...planDe(1), pickeados: true };
    pickear(wms, plan.lineas, 0);
    const r = await correr(plan, wms.deps);
    expect(r.resultado).toBe("omitida");
    expect(wms.envios).toHaveLength(0);
  });
});
