import { describe, expect, it } from "vitest";

import { ESPERA_ASENTAR_MS, ejecutarOla, formularioOla, type DepsOlaEcom, type OlaAEnviar } from "./olasEcomEjecucion";

const EXITO = JSON.stringify({ resultado: "EXITO", mensajes: ["<b>PLAN GENERADO</b>"] });
const ERROR = JSON.stringify({ resultado: "ERROR", mensajes: ["Algo salió mal"] });
const ADVERTENCIA = JSON.stringify({
  resultado: "ADVERTENCIA",
  mensajes: ["<b>PLAN GENERADO</b>", "@El SKU V1%024 no puede surtirse porque no hay stock en el sector indicado"],
});
const ADVERTENCIA_SIN_PLAN = JSON.stringify({ resultado: "ADVERTENCIA", mensajes: ["@El SKU V1%024 no puede surtirse porque no hay stock en el sector indicado"] });

const ola = (o: Partial<OlaAEnviar> = {}): OlaAEnviar => ({
  nombre: "INTRA 26/10",
  paqueteIds: [101, 102],
  sectorId: 7,
  pickerId: 55,
  modalidad: "SM",
  ...o,
});

/**
 * WMS falso: guarda el estado de cada paquete y responde cada envío con `respuesta`. Un envío "planifica" (pasa los
 * paquetes del formulario a OD_PLANIFICADA) salvo `planifica: false`. `esperar` resuelve al instante.
 */
function crearWms(
  estados: Record<number, string>,
  opciones: { respuesta?: string; status?: number; planifica?: boolean; envioFalla?: boolean; lecturaFalla?: (n: number) => boolean; extra?: Record<string, unknown>[] } = {},
) {
  const estado = new Map(Object.entries(estados).map(([id, e]) => [id, e]));
  const envios: URLSearchParams[] = [];
  const esperas: number[] = [];
  let lecturas = 0;
  const deps: DepsOlaEcom = {
    estadoPaquetes: async () => {
      lecturas++;
      if (opciones.lecturaFalla?.(lecturas)) throw new Error("WMS caído");
      return [...[...estado.entries()].map(([paquete_id, estado_pedido]) => ({ paquete_id: Number(paquete_id), estado_pedido })), ...(opciones.extra ?? [])];
    },
    enviar: async (form) => {
      envios.push(form);
      if (opciones.planifica !== false) {
        for (const [k, v] of form.entries()) if (k.endsWith(".paquete_id")) estado.set(v, "OD_PLANIFICADA");
      }
      if (opciones.envioFalla) throw new Error("timeout");
      return { status: opciones.status ?? 200, cuerpo: opciones.respuesta ?? EXITO };
    },
    esperar: async (ms) => {
      esperas.push(ms);
    },
  };
  return { deps, envios, esperas, lecturas: () => lecturas };
}

describe("formularioOla", () => {
  it("arma el formulario de la ventana con picker y modalidad SM", () => {
    expect([...formularioOla(ola(), ola()).entries()]).toEqual([
      ["type", "OLA"],
      ["nombre", "INTRA 26/10"],
      ["sectores", "7"],
      ["picker", "55"],
      ["mod_ecom", "SM"],
      ["paquetes[0].paquete_id", "101"],
      ["paquetes[1].paquete_id", "102"],
      ["tipo_orden", "ECOM"],
    ]);
  });

  it("SU va sin picker (el campo no se envía)", () => {
    const form = formularioOla(ola({ paqueteIds: [9] }), { sectorId: 7, pickerId: null, modalidad: "SU" });
    expect(form.has("picker")).toBe(false);
    expect(form.get("mod_ecom")).toBe("SU");
  });
});

describe("ejecutarOla", () => {
  it("envía, espera a que asiente y da ok si el WMS respondió EXITO y todo quedó OD_PLANIFICADA", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { extra: [{ paquete_id: 999, estado_pedido: "OD_PENDIENTE" }] });
    expect(await ejecutarOla(ola(), wms.deps)).toEqual({ resultado: "ok", mensaje: "EXITO", envio: "ok" });
    expect(wms.envios).toHaveLength(1);
    expect(wms.esperas).toEqual([ESPERA_ASENTAR_MS]);
    expect(wms.lecturas()).toBe(2);
  });

  it("una ADVERTENCIA con PLAN GENERADO también es ok, con los avisos", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { respuesta: ADVERTENCIA });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "ok", envio: "ok" });
    expect(r.mensaje).toMatch(/^EXITO con avisos del WMS/);
    expect(r.mensaje).toContain("V1%024");
  });

  it("omite sin enviar si falta un paquete", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE" });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "omitida", envio: null });
    expect(r.mensaje).toMatch(/No encontré en el WMS 1 de los pedidos de la ola \(102\)/);
    expect(wms.envios).toHaveLength(0);
  });

  it("omite sin enviar si algún paquete ya no está pendiente (nunca planifica dos veces)", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PLANIFICADA" });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "omitida", envio: null });
    expect(r.mensaje).toMatch(/1 pedido\(s\) ya no están pendientes en el WMS \(OD_PLANIFICADA\)/);
    expect(wms.envios).toHaveLength(0);
  });

  it("un paquete repetido con una fila no pendiente también se omite", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { extra: [{ paquete_id: "102", estado_pedido: "OD_PICKEADA" }] });
    expect(await ejecutarOla(ola(), wms.deps)).toMatchObject({ resultado: "omitida", envio: null });
    expect(wms.envios).toHaveLength(0);
  });

  it("si no puede leer el estado antes, error sin enviar", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { lecturaFalla: (n) => n === 1 });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: null });
    expect(r.mensaje).toMatch(/no se envió la ola/);
    expect(wms.envios).toHaveLength(0);
  });

  it("si envió pero no puede verificar, error con aviso de revisar antes de repetir", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { lecturaFalla: (n) => n === 2 });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: "error" });
    expect(r.mensaje).toMatch(/Se envió la ola pero no pude verificar el resultado \(WMS caído\)\. Revisá en el WMS antes de repetirla\./);
  });

  it("ERROR del WMS: error con la respuesta", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { respuesta: ERROR, planifica: false });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: "error" });
    expect(r.mensaje).toMatch(/El WMS respondió ERROR \(HTTP 200\).*Algo salió mal.*Los pedidos siguen sin planificar\./);
  });

  it("una ADVERTENCIA sin PLAN GENERADO es falla", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { respuesta: ADVERTENCIA_SIN_PLAN, planifica: false });
    expect(await ejecutarOla(ola(), wms.deps)).toMatchObject({ resultado: "error", envio: "error" });
  });

  it("EXITO pero los paquetes no figuran planificados: error", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { planifica: false });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: "error" });
    expect(r.mensaje).toMatch(/respondió EXITO pero los pedidos no figuran planificados/);
  });

  it("respuesta que no es JSON pero los paquetes quedaron planificados: error y avisa que figuran planificados", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { respuesta: "<html>", status: 200 });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: "error" });
    expect(r.mensaje).toMatch(/algo inesperado.*Los pedidos figuran planificados: revisá la planificación en el WMS\./);
  });

  it("si el envío falla igual relee y pide revisar antes de repetir", async () => {
    const wms = crearWms({ 101: "OD_PENDIENTE", 102: "OD_PENDIENTE" }, { envioFalla: true, planifica: false });
    const r = await ejecutarOla(ola(), wms.deps);
    expect(r).toMatchObject({ resultado: "error", envio: "error" });
    expect(r.mensaje).toMatch(/El envío al WMS falló \(timeout\)\. Los pedidos todavía no figuran planificados\. Revisá en el WMS antes de repetirla\./);
    expect(wms.lecturas()).toBe(2);
  });
});
