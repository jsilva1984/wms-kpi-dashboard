import { describe, expect, it } from "vitest";

import {
  contarRecogidas,
  DESPACHO_INICIAL,
  leerDespacho,
  leerUbicar,
  reducirDespacho,
  reducirUbicar,
  siguientePosicion,
  situacionDespacho,
  textoPlano,
  UBICAR_INICIAL,
  type EstadoDespacho,
  type EstadoUbicar,
  type PedidoRecoger,
  type PedidoUbicar,
} from "@/lib/pack-hold/handheld";
import type { CodigoResultado, Plan, Resultado } from "@/schemas/pack-hold/packHold";

const resultado = (ok: boolean, codigo: CodigoResultado, extra: Partial<Resultado> = {}): Resultado => ({
  ok,
  codigo,
  mensaje: `motivo ${codigo}`,
  guia: 501,
  cliente: "2233 LOCAL",
  posicion: null,
  posiciones: 0,
  hoy: null,
  ...extra,
});

describe("ubicar", () => {
  const guardar: PedidoUbicar = { tipo: "guardar", contenedor: "C1", posicion: "N2-1" };
  const paso2: EstadoUbicar = {
    contenedor: { codigo: "C1", guia: 501, cliente: "2233 LOCAL", posiciones: 0 },
    aviso: null,
    fallido: null,
  };
  const responder = (estado: EstadoUbicar, pedido: PedidoUbicar, r: Resultado) =>
    reducirUbicar(estado, { tipo: "respuesta", pedido, resultado: r });

  it("busca el contenedor y pasa a la posición", () => {
    expect(leerUbicar(UBICAR_INICIAL, " c 1 ")).toEqual({ pedido: { tipo: "buscar", contenedor: "C1" } });
    const e = responder(UBICAR_INICIAL, { tipo: "buscar", contenedor: "C1" }, resultado(true, "contenedor", { posiciones: 2 }));
    expect(e.contenedor).toEqual({ codigo: "C1", guia: 501, cliente: "2233 LOCAL", posiciones: 2 });
    expect(leerUbicar(e, "n2-1")).toEqual({ pedido: guardar });
  });

  it("no manda el contenedor como posición", () => {
    expect(leerUbicar(paso2, "c1")).toHaveProperty("aviso");
  });

  it("al guardar vuelve al paso 1 y dice cuántas van hoy", () => {
    const e = responder(paso2, guardar, resultado(true, "registrada", { posicion: "N2-1", posiciones: 1, hoy: 7 }));
    expect(e.contenedor).toBeNull();
    expect(e.aviso?.tono).toBe("ok");
    expect(textoPlano(e.aviso!.titulo)).toBe("Guía 501 guardada en N2-1");
    expect(textoPlano(e.aviso!.detalle)).toBe("Hoy guardaste 7 posiciones.");
  });

  it("repetir una ubicación es un éxito", () => {
    const e = responder(paso2, guardar, resultado(true, "ya_registrada", { posicion: "N2-1", posiciones: 1 }));
    expect(textoPlano(e.aviso!.titulo)).toBe("Guía 501 ya estaba guardada en N2-1");
  });

  it.each(["posicion_invalida", "zona_no_habilitada", "posicion_ocupada"] as const)("%s sigue en el paso 2", (codigo) => {
    const e = responder(paso2, guardar, resultado(false, codigo));
    expect(e.contenedor).toBe(paso2.contenedor);
    expect(e.aviso?.tono).toBe("rechazo");
  });

  it.each(["contenedor_desconocido", "guia_no_pendiente", "guia_en_plan"] as const)("%s vuelve al paso 1", (codigo) => {
    expect(responder(paso2, guardar, resultado(false, codigo)).contenedor).toBeNull();
  });

  it("sin red conserva el paso y la lectura para reintentar", () => {
    const e = reducirUbicar(paso2, { tipo: "falla", pedido: guardar, falla: { mensaje: "Sin red.", status: 0 } });
    expect(e.contenedor).toBe(paso2.contenedor);
    expect(e.fallido).toEqual(guardar);
    expect(textoPlano(e.aviso!.titulo)).toBe("No se guardó");
  });

  it("con la sesión vencida no ofrece reintentar", () => {
    const e = reducirUbicar(paso2, { tipo: "falla", pedido: guardar, falla: { mensaje: "Venció.", status: 401 } });
    expect(e.fallido).toBeNull();
    expect(e.aviso?.sesionVencida).toBe(true);
  });

  it("numera los avisos seguidos", () => {
    const uno = responder(paso2, guardar, resultado(false, "posicion_ocupada"));
    expect(responder(uno, guardar, resultado(false, "posicion_ocupada")).aviso?.n).toBe(2);
  });
});

describe("despacho", () => {
  const plan: Plan = {
    id: 9,
    codigo: "PH-LOCAL",
    cliente: "2233 LOCAL",
    estado: "en_curso",
    creadoEn: "2026-12-30T10:00:00Z",
    creadoPor: null,
    cerradoEn: null,
    guias: [501],
    posiciones: [
      { posicion: "N2-1", guia: 501, ok: true },
      { posicion: "N2-2", guia: 501, ok: false },
      { posicion: "N2-3", guia: 501, ok: false },
    ],
  };
  const pedido: PedidoRecoger = { planId: 9, posicion: "N2-3", contenedor: "C1" };
  const elegido = reducirDespacho(DESPACHO_INICIAL, { tipo: "elegir", plan });
  const paso2 = reducirDespacho(elegido, { tipo: "posicion", posicion: "N2-3" });
  const responder = (estado: EstadoDespacho, r: Resultado) =>
    reducirDespacho(estado, { tipo: "respuesta", pedido, resultado: r });

  it("valida la posición contra el plan y acepta cualquiera pendiente", () => {
    expect(leerDespacho(null, plan, "n2-3")).toEqual({ posicion: "N2-3" });
    expect(leerDespacho(null, plan, "N2-1")).toHaveProperty("aviso");
    expect(leerDespacho(null, plan, "Z9")).toHaveProperty("aviso");
  });

  it("en el paso 2 manda el contenedor, no la misma posición", () => {
    expect(leerDespacho("N2-3", plan, "c1")).toEqual({ pedido });
    expect(leerDespacho("N2-3", plan, "N2-3")).toHaveProperty("aviso");
  });

  it("marca la recogida antes de que el servidor refresque la lista", () => {
    const e = responder(paso2, resultado(true, "recogida"));
    expect(e.posicion).toBeNull();
    const s = situacionDespacho(e, [plan], false);
    if (s.tipo !== "recogiendo") throw new Error(s.tipo);
    expect(contarRecogidas(s.plan)).toBe(2);
    expect(siguientePosicion(s.plan)?.posicion).toBe("N2-2");
  });

  it.each(["contenedor_otra_guia", "contenedor_desconocido"] as const)("%s sigue en el paso 2", (codigo) => {
    const e = responder(paso2, resultado(false, codigo));
    expect(e.posicion).toBe("N2-3");
    expect(e.aviso?.tono).toBe("rechazo");
  });

  it("ya recogida: rechazo si fue otro, éxito si era nuestro intento cortado", () => {
    const otro = responder(paso2, resultado(false, "posicion_ya_recogida"));
    expect(otro.posicion).toBeNull();
    expect(otro.aviso?.tono).toBe("rechazo");

    const cortado = reducirDespacho(paso2, { tipo: "falla", pedido, falla: { mensaje: "Sin red.", status: 0 } });
    expect(cortado.fallido).toEqual(pedido);
    expect(responder(cortado, resultado(false, "posicion_ya_recogida")).aviso?.tono).toBe("ok");
  });

  it("plan completo cierra aunque ya no venga entre los activos", () => {
    const e = responder(paso2, resultado(true, "plan_completo"));
    expect(situacionDespacho(e, [], false).tipo).toBe("completo");
  });

  it("avisa si el plan dejó de estar activo, salvo con una lectura en curso", () => {
    expect(situacionDespacho(elegido, [], false).tipo).toBe("inactivo");
    expect(situacionDespacho(elegido, [], true).tipo).toBe("recogiendo");
    expect(situacionDespacho(elegido, undefined, false).tipo).toBe("recogiendo");
    expect(situacionDespacho(elegido, [{ ...plan, estado: "cancelado" }], false).tipo).toBe("inactivo");
    expect(situacionDespacho(responder(paso2, resultado(false, "plan_no_activo")), [plan], false).tipo).toBe("inactivo");
  });

  it("sin plan elegido muestra la lista", () => {
    expect(situacionDespacho(DESPACHO_INICIAL, [plan], false).tipo).toBe("lista");
  });
});
