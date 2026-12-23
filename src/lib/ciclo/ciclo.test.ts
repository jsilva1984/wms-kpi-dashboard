import { describe, expect, it } from "vitest";

import { agruparOlas, clavePedido, esCajaDePedido, EstadosWmsSchema, hitosDe, instanteAr, mercaderiaPorPedido, pedidosDeCaja, trackingPedido } from "@/lib/ciclo/mapear";
import { aPedidoCiclo, etapaDe, faltanDespachar, percentil, textoHoras, tiemposDe } from "@/lib/ciclo/reglas";
import type { HechosCiclo } from "@/schemas/ciclo/ciclo";

const base: HechosCiclo = {
  tracking: "REP-1-99-000001", pedido: "000001", nombre: null, tipo: "REP", marca: "CHEEKY", tienda: "1000", cliente: "TIENDA", grupoCliente: null, mercaderia: "producto",
  estadoWms: "OD_PICKEADA", unidades: 56, planificadas: 49, pickeadas: 49, separadas: 49, pendientesOla: 0, enPreDespacho: 0, enGuia: 0,
  ingresoEn: "2026-12-21T12:00:00-03:00", planificadoEn: "2026-12-21T13:00:00-03:00", primerPickEn: null,
  ultimaSeparacionEn: "2026-12-22T12:00:00-03:00", despachadoEn: null, estadoGuia: null, guias: [], olas: [], cajas: [],
};
const etapa = (p: Partial<HechosCiclo>) => etapaDe({ ...base, ...p });

describe("etapaDe", () => {
  it("recorre las etapas en orden", () => {
    const cero = { planificadas: 0, pickeadas: 0, separadas: 0 };
    expect(etapa({ ...cero, estadoWms: "OD_PENDIENTE" })).toBe("ingresado");
    expect(etapa({ ...cero, planificadas: 49, estadoWms: "OD_PLANIFICADA", pendientesOla: 49 })).toBe("planificado");
    expect(etapa({ pickeadas: 20, separadas: 0, pendientesOla: 29 })).toBe("en_picking");
    expect(etapa({ separadas: 30 })).toBe("en_picking");
    expect(etapa({})).toBe("separado");
    expect(etapa({ enPreDespacho: 49 })).toBe("pre_despacho");
    expect(etapa({ enGuia: 49 })).toBe("despachado");
  });
  it("con una parte en guía, manda lo que falta", () => {
    expect(etapa({ enGuia: 20, enPreDespacho: 29 })).toBe("pre_despacho");
    expect(etapa({ enGuia: 20, enPreDespacho: 10 })).toBe("separado");
    expect(etapa({ planificadas: 56, enGuia: 49, pendientesOla: 7 })).toBe("en_picking");
  });
  it("una línea de ola abierta con todo lo planificado pickeado no cuenta", () => {
    expect(etapa({ pendientesOla: 13, enGuia: 49 })).toBe("despachado");
  });
  it("lo planificado sin stock (línea finalizada) no frena el despacho", () => {
    expect(etapa({ planificadas: 56, enGuia: 49 })).toBe("despachado");
  });
  it("terminado a mano: Pre despacho mientras haya cajas con remito, despachado si salió algo", () => {
    const t = { estadoWms: "OD_TERMINADO" };
    expect(etapa({ ...t, enPreDespacho: 49 })).toBe("pre_despacho");
    expect(etapa({ ...t, enGuia: 45 })).toBe("despachado");
    expect(etapa(t)).toBe("cerrado_sin_guia");
  });
});

describe("faltanDespachar", () => {
  const faltan = (p: Partial<HechosCiclo>) => faltanDespachar(aPedidoCiclo({ ...base, ...p }, new Date("2026-12-23T12:00:00-03:00")));
  it("cuenta lo separado que no está en guía, aunque el pedido esté terminado en el WMS", () => {
    expect(faltan({ estadoWms: "OD_TERMINADO", separadas: 22, enPreDespacho: 20, enGuia: 2 })).toBe(20);
    expect(faltan({})).toBe(49);
    expect(faltan({ separadas: 30, enGuia: 10 })).toBe(20);
  });
  it("0 si salió todo, si todavía se está separando o si se cerró sin guía", () => {
    expect(faltan({ enGuia: 49 })).toBe(0);
    expect(faltan({ separadas: 30 })).toBe(0);
    expect(faltan({ estadoWms: "OD_TERMINADO" })).toBe(0);
  });
});

describe("tiempos", () => {
  const ahora = new Date("2026-12-25T12:00:00-03:00");
  it("mide hasta el despacho o hasta ahora, y marca demorados solo a los abiertos", () => {
    const abierto = aPedidoCiclo(base, ahora);
    expect([abierto.horas, abierto.demorado]).toEqual([96, true]);
    const listo = aPedidoCiclo({ ...base, enGuia: 49, despachadoEn: "2026-12-22T14:00:00-03:00" }, ahora);
    expect([listo.etapa, listo.horas, listo.demorado, listo.parcial]).toEqual(["despachado", 26, false, false]);
    expect(aPedidoCiclo({ ...base, enGuia: 1 }, ahora).parcial).toBe(true);
    const t = tiemposDe([abierto, listo]);
    expect(t.cicloTotal).toEqual({ p50: 26, p90: 26, casos: 1 });
    expect(t.separadoADespacho.p50).toBe(2);
    expect(t.planificacionASeparado.casos).toBe(2);
  });
  it("percentil = primer valor cuyo acumulado llega a p %", () => {
    expect(percentil([], 50)).toBeNull();
    expect(percentil([4, 1, 3, 2], 50)).toBe(2);
    expect(percentil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
  });
  it("textoHoras", () => {
    expect([null, 0.5, 5.4, 24, 50].map(textoHoras)).toEqual(["—", "30 min", "5 h 24 min", "1 d", "2 d 2 h"]);
  });
});

describe("mapeo del WMS", () => {
  it("tracking del paquete → pedido × tienda", () => {
    expect(trackingPedido("REP-1-3352-256891-2")).toBe("REP-1-3352-256891");
    expect(trackingPedido("REP-1-14-PAC0000008922-12")).toBe("REP-1-14-PAC0000008922");
    expect(trackingPedido("B2B-2-417-WMS0000256581")).toBe("B2B-2-417-WMS0000256581");
    expect(trackingPedido("44873216549")).toBeNull();
    expect(trackingPedido(null)).toBeNull();
  });
  it("solo DP, PA y PT llevan pedidos", () => {
    expect(["DP1", "PA22", "PT3", "CI4", "GU5", "DP1/../x"].map(esCajaDePedido)).toEqual([true, true, true, false, false, false]);
  });
  it("producto o insumos según lo que tenga más unidades", () => {
    const f = (nro_pedido: string, grupo: string | null, unidades: number, tienda = "1000") => ({
      tipo_orden: "REP", razon_social: "CHEEKY", nro_pedido, tienda, grupo, unidades,
    });
    const m = mercaderiaPorPedido([
      f("1", "PACKAGING", 90), f("1", "ROPA", 10),
      f("2", "Materiales Empaque ", 10), f("2", "ROPA", 90),
      f("3", "VIDRIERA", 5), f("3", "ROPA", 5),
      f("1", null, 7, "2000"),
    ]);
    const de = (p: string, tienda = "1000") => m.get(clavePedido(f(p, null, 0, tienda)));
    expect([de("1"), de("2"), de("3"), de("1", "2000"), de("4")]).toEqual(["insumos", "producto", "producto", "producto", undefined]);
  });
  it("fecha local de Argentina", () => {
    expect(instanteAr("21/12/2026 12:53:58")).toBe("2026-12-21T12:53:58-03:00");
    expect(instanteAr("2026-12-21")).toBeNull();
  });
  it("hitos: ignora el orden de llegada y descarta los demás datos del usuario", () => {
    const e = (id: number, de: string | null, a: string, hora: string, quien: string) => ({
      pedido_estadoId: id, estado_origen: de ? { valor: de } : null, estado_destino: { valor: a },
      fecha: `2026-12-21T${hora}:00.000+00:00`, usuario: { ssoId: quien, password: "secreto" },
    });
    const crudos = EstadosWmsSchema.parse([
      e(5, "OD_PICKEADA", "OD_PICKEADA", "18:00", "sep2"),
      e(1, null, "OD_PENDIENTE", "10:00", "alta"),
      e(2, "OD_PENDIENTE", "OD_PLANIFICADA", "11:00", "plan"),
      e(3, "OD_PLANIFICADA", "OD_PICKEADA", "12:00", "pick"),
      e(4, "OD_PICKEADA", "OD_PICKEADA", "15:00", "sep1"),
    ]);
    expect(JSON.stringify(crudos)).not.toContain("secreto");
    expect(hitosDe("T", crudos)).toMatchObject({
      creado_por: "alta", planificado_por: "plan", primer_pick_por: "pick", ultima_sep_por: "sep2",
      ultima_sep_en: "2026-12-21T18:00:00.000+00:00", terminado_en: null,
    });
  });
  it("olas y cajas suman por pedido × tienda", () => {
    const l = { nombre: "1-OLA", fecha: "2026-12-21", usuario_creacion: "x", unidades_requeridas: 5 };
    expect(
      agruparOlas([
        { ...l, tracking_number_colecta: "REP-1-9-1-1", estado_linea_picking: "PI_FINALIZADO", unidades_pickeadas: 3 },
        { ...l, tracking_number_colecta: "REP-1-9-1-2", estado_linea_picking: "PI_PENDIENTE", unidades_pickeadas: 1 },
        { ...l, tracking_number_colecta: "ECOM", estado_linea_picking: "PI_PENDIENTE", unidades_pickeadas: 0 },
      ]),
    ).toEqual([{ tracking: "REP-1-9-1", nombre: "1-OLA", fecha: "2026-12-21", usuario: "x", requeridas: 10, pickeadas: 4, pendientes: 4 }]);
    expect(
      pedidosDeCaja([
        { tracking_number_colecta: "REP-1-9-1-1", unidades: 2 },
        { tracking_number_colecta: "REP-1-9-1-2", unidades: 3 },
        { tracking_number_colecta: null, unidades: 9 },
      ]),
    ).toEqual([{ tracking: "REP-1-9-1", unidades: 5 }]);
  });
});
