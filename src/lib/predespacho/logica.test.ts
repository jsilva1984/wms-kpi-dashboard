import { describe, expect, it } from "vitest";

import {
  armarPlanesDespacho,
  clasificar,
  clasificarDespacho,
  clientesDe,
  correccionDe,
  elegirSucursal,
  errorDeResultado,
  estadoDe,
  estadosPallet,
  filtrarClientes,
  formEditar,
  formRemitos,
  formReasignar,
  localDe,
  necesitaReasignar,
  unidadesDe,
  palletDelContenedor,
  parsearContenedores,
  preDelContenedor,
  prePorContenedor,
} from "@/lib/predespacho/logica";
import type { ContenedorValidado } from "@/schemas/predespacho/predespacho";

const preFila = (numero: string, cliente: string, remito: string | null = null, generado: boolean | null = null) => ({
  palletId: 1608431, numero, clienteNombre: cliente, unidades: 5, remito, remito_generado: generado,
});

describe("parsearContenedores", () => {
  it("acepta líneas, espacios, comas y punto y coma; sin repetidos y en mayúsculas", () => {
    expect(parsearContenedores("ci1332764\nCI1332770, DP1608431;ci1332764 \n\n")).toEqual(["CI1332764", "CI1332770", "DP1608431"]);
  });
});

describe("preDelContenedor y clasificar", () => {
  it("se queda con el contenedor exacto (el filtro del WMS es por contenido)", () => {
    const pre = preDelContenedor([preFila("DP1608431", "1198 - VILLA DEVOTO"), preFila("DP16084310", "1005 - PASEO ALCORTA")], "DP1608431");
    expect(pre).toHaveLength(1);
    expect(pre[0].cliente).toBe("1198 - VILLA DEVOTO");
  });
  it("LISTO si ya está en el destino, REASIGNAR si está en otro cliente", () => {
    const pre = preDelContenedor([preFila("DP1608431", "1198 - VILLA DEVOTO")], "DP1608431");
    expect(clasificar(pre, "1198", false)).toBe("LISTO");
    expect(clasificar(pre, "1005", false)).toBe("REASIGNAR");
  });
  it("CON_REMITO, NO_ENCONTRADO y EN_OTRO_PLAN", () => {
    expect(clasificar(preDelContenedor([preFila("DP1", "1005 - X", "1056-00571717", true)], "DP1"), "1005", false)).toBe("CON_REMITO");
    expect(clasificar([], "1005", false)).toBe("NO_ENCONTRADO");
    expect(clasificar(preDelContenedor([preFila("DP1", "1005 - X")], "DP1"), "1005", true)).toBe("EN_OTRO_PLAN");
  });
});

describe("reasignación", () => {
  const pallet = palletDelContenedor(
    { content: [{ palletId: 1608431, numero: "DP1608431", tipo: "DP", sellerId: null, estadoId: 53, tienda: null, clienteId: 31, sucursalId: 32, ruta: null, curva: null, grupo: null }] },
    "DP1608431",
  )!;
  it("detecta cliente o lugar de entrega distintos", () => {
    expect(necesitaReasignar(pallet, 4, 5)).toBe(true);
    expect(necesitaReasignar(pallet, 31, 5)).toBe(true);
    expect(necesitaReasignar(pallet, 31, 32)).toBe(false);
  });
  it("reenvía los campos actuales y manda sucursalId además de sucursal", () => {
    expect(Object.fromEntries(formReasignar(pallet, 4, 5))).toEqual({
      palletId: "1608431", tipo: "DP", sellerId: "", estadoId: "53", tienda: "", clienteId: "4",
      sucursal: "5", sucursalId: "5", ruta: "", curva: "", grupo: "",
    });
  });
  it("formulario de remitos con un palletId por parámetro", () => {
    expect(formRemitos([1, 2]).toString()).toBe("cantidad=1&pallets=1&pallets=2&impresora_id=");
  });
});

describe("corregir contenedores", () => {
  const estados = estadosPallet([
    { estadoId: 2, valor: "PA_PENDIENTE", agrupador: "PA", descripcion: "Pendiente", orden: 1, colorhex: null },
    { estadoId: 30, valor: "PA_CARGA_INICIAL_A", agrupador: "PA" },
    { estadoId: 31, valor: "PA_CARGA_INICIAL_C", agrupador: "PA" },
    { estadoId: 52, valor: "PA_FINISHING_A", agrupador: "PA" },
    { estadoId: 53, valor: "PA_FINISHING_C", agrupador: "PA" },
    { estadoId: 60, valor: "PA_HUERFANO_A", agrupador: "PA" },
    { estadoId: null, valor: "PA_ROTO" },
    { estadoId: 99, valor: "  " },
  ]);
  const gu = (cambios: Record<string, unknown> = {}) =>
    palletDelContenedor(
      {
        content: [
          {
            palletId: 1469667, numero: "GU1469667", estadoId: 30, estadoValor: "PA_CARGA_INICIAL_A", clienteId: null, sucursalId: null,
            clienteNombre: null, clienteCodigo: null, tipo: "GU", tienda: "GRUPO", curva: "R", grupo: "SURTIDO", ruta: null, sellerId: 1,
            unidades: 40, ...cambios,
          },
        ],
      },
      "GU1469667",
    )!;

  it("estadosPallet: array plano, descarta filas sin id o sin valor", () => {
    expect(estados.map((e) => e.valor)).toEqual(["PA_PENDIENTE", "PA_CARGA_INICIAL_A", "PA_CARGA_INICIAL_C", "PA_FINISHING_A", "PA_FINISHING_C", "PA_HUERFANO_A"]);
    expect(estadosPallet({ content: [{ estadoId: 31, valor: "PA_CARGA_INICIAL_C" }] })).toEqual([{ estadoId: 31, valor: "PA_CARGA_INICIAL_C" }]);
  });

  it("correccionDe: sin pallet → todo null", () => {
    expect(correccionDe(null, estados)).toEqual({ estadoWms: null, correccion: null, estadoIdNuevo: null });
  });

  it("correccionDe: _A sin local → cierra y asigna local", () => {
    expect(correccionDe(gu(), estados)).toEqual({
      estadoWms: "PA_CARGA_INICIAL_A",
      correccion: { estadoNuevo: "PA_CARGA_INICIAL_C", asignarLocal: true, tipoNuevo: "CI", tipoActual: "GU" },
      estadoIdNuevo: 31,
    });
  });

  it("correccionDe: _A con local → solo cierra", () => {
    expect(correccionDe(gu({ estadoId: 52, estadoValor: "PA_FINISHING_A", clienteId: 23, sucursalId: 24 }), estados)).toEqual({
      estadoWms: "PA_FINISHING_A",
      correccion: { estadoNuevo: "PA_FINISHING_C", asignarLocal: false, tipoNuevo: "DP", tipoActual: "GU" },
      estadoIdNuevo: 53,
    });
  });

  it("correccionDe: _C tipo CI sin local → solo asigna local; _C tipo CI con local → no corregible", () => {
    expect(correccionDe(gu({ estadoId: 31, estadoValor: "PA_CARGA_INICIAL_C", tipo: "CI" }), estados)).toEqual({
      estadoWms: "PA_CARGA_INICIAL_C",
      correccion: { estadoNuevo: null, asignarLocal: true, tipoNuevo: null, tipoActual: "CI" },
      estadoIdNuevo: null,
    });
    expect(correccionDe(gu({ estadoId: 31, estadoValor: "PA_CARGA_INICIAL_C", tipo: "CI", clienteId: 23 }), estados)).toEqual({
      estadoWms: "PA_CARGA_INICIAL_C",
      correccion: null,
      estadoIdNuevo: null,
    });
  });

  it("correccionDe: _C con local pero tipo GU → solo cambia el tipo (caso GU1399255)", () => {
    expect(correccionDe(gu({ estadoId: 31, estadoValor: "PA_CARGA_INICIAL_C", clienteId: 103, sucursalId: 104 }), estados)).toEqual({
      estadoWms: "PA_CARGA_INICIAL_C",
      correccion: { estadoNuevo: null, asignarLocal: false, tipoNuevo: "CI", tipoActual: "GU" },
      estadoIdNuevo: null,
    });
    expect(
      correccionDe(gu({ estadoId: 53, estadoValor: "PA_FINISHING_C", tipo: "dp", clienteId: 103, sucursalId: 104 }), estados).correccion,
    ).toBeNull();
  });

  it("correccionDe: otro estado o _A sin su _C → no corregible", () => {
    expect(correccionDe(gu({ estadoId: 2, estadoValor: "PA_PENDIENTE" }), estados).correccion).toBeNull();
    expect(correccionDe(gu({ estadoId: 2, estadoValor: "PA_PENDIENTE" }), estados).estadoWms).toBe("PA_PENDIENTE");
    expect(correccionDe(gu({ estadoId: 60, estadoValor: "PA_HUERFANO_A" }), estados).correccion).toBeNull();
    expect(correccionDe(gu({ estadoValor: null }), estados)).toEqual({ estadoWms: null, correccion: null, estadoIdNuevo: null });
  });

  it("formEditar: estado, cliente y lugar de entrega indicados; el resto tal cual", () => {
    expect(Object.fromEntries(formEditar(gu(), { estadoId: 31, clienteId: 4, sucursalId: 5 }))).toEqual({
      palletId: "1469667", tipo: "GU", sellerId: "1", estadoId: "31", tienda: "GRUPO", clienteId: "4",
      sucursal: "5", sucursalId: "5", ruta: "", curva: "R", grupo: "SURTIDO",
    });
    const p = gu({ clienteId: 23, sucursalId: 24 });
    expect(Object.fromEntries(formEditar(p, { estadoId: 31, clienteId: p.clienteId, sucursalId: p.sucursalId }))).toMatchObject({
      estadoId: "31", clienteId: "23", sucursal: "24", sucursalId: "24",
    });
    expect(Object.fromEntries(formEditar(gu(), { estadoId: 31, clienteId: null, sucursalId: undefined }))).toMatchObject({
      clienteId: "", sucursal: "", sucursalId: "",
    });
    expect(Object.fromEntries(formEditar(gu(), { estadoId: 31, clienteId: 4, sucursalId: 5, tipo: "CI" })).tipo).toBe("CI");
    expect(Object.fromEntries(formEditar(gu(), { estadoId: 31, clienteId: 4, sucursalId: 5, tipo: null })).tipo).toBe("GU");
    expect(() => formEditar(gu({ palletId: null }), { estadoId: 31, clienteId: 4, sucursalId: 5 })).toThrow();
  });

  it("localDe, estadoDe y unidadesDe", () => {
    expect(localDe(gu())).toBeNull();
    expect(localDe(null)).toBeNull();
    expect(localDe(gu({ clienteCodigo: "1116", clienteNombre: "SAN JUSTO - CHEEK S.A." }))).toBe("1116 - SAN JUSTO - CHEEK S.A.");
    expect(localDe(gu({ clienteCodigo: "1116", clienteNombre: "1116 - SAN JUSTO - CHEEK S.A." }))).toBe("1116 - SAN JUSTO - CHEEK S.A.");
    expect(localDe(gu({ clienteCodigo: "1116" }))).toBe("1116");
    expect(estadoDe(gu())).toBe("PA_CARGA_INICIAL_A");
    expect(estadoDe(null)).toBeNull();
    expect(unidadesDe(gu())).toBe(40);
    expect(unidadesDe(gu({ unidades: "40" }))).toBeNull();
  });
});

describe("respuestas, clientes y lugares de entrega", () => {
  it("resultado del WMS", () => {
    expect(errorDeResultado({ resultado: "EXITO", mensajes: [] })).toBeNull();
    expect(errorDeResultado({ resultado: "ERROR", mensajes: ["Enviado a GACI"] })).toBe("Enviado a GACI");
    expect(errorDeResultado("<html>")).toBe("Respuesta inesperada del WMS.");
  });
  it("busca clientes por cualquier parte, el código exacto primero", () => {
    const cl = clientesDe([
      { clienteId: 4, codigo: "1005", nombre: "PASEO ALCORTA   " },
      { clienteId: 23, codigo: "1112", nombre: "CBA. PASEO LIBERTAD-CHEEK S.A." },
      { clienteId: 0, codigo: "X", nombre: "INVALIDO" },
    ]);
    expect(cl).toHaveLength(2);
    expect(filtrarClientes(cl, "libert").map((c) => c.codigo)).toEqual(["1112"]);
    expect(filtrarClientes(cl, "paseo").map((c) => c.codigo)).toEqual(["1005", "1112"]);
    expect(filtrarClientes(cl, "1112").map((c) => c.codigo)).toEqual(["1112"]);
  });
  it("lugar de entrega: único, el 1 del código, o error", () => {
    expect(elegirSucursal([{ sucursalId: 5, descripcion: "LUGAR DE ENTREGA 1 DE 1005" }], "1005")).toEqual({ sucursalId: 5, descripcion: "LUGAR DE ENTREGA 1 DE 1005" });
    expect(elegirSucursal([{ sucursalId: 7, descripcion: "OTRO" }, { sucursalId: 5, descripcion: "LUGAR DE ENTREGA 1 DE 1005" }], "1005")).toEqual({ sucursalId: 5, descripcion: "LUGAR DE ENTREGA 1 DE 1005" });
    expect("error" in elegirSucursal([], "1005")).toBe(true);
    expect("error" in elegirSucursal([{ sucursalId: 7, descripcion: "A" }, { sucursalId: 8, descripcion: "B" }], "1005")).toBe(true);
  });
});

describe("despacho", () => {
  const fila = (cliente: string | null, generado = false) => ({ palletId: 1, cliente, unidades: 10, remito: generado ? "1056-1" : null, generado });

  it("clasificarDespacho: sin reasignar; exige local y sin remito", () => {
    expect(clasificarDespacho([fila("1112 - CBA")], false)).toBe("LISTO");
    expect(clasificarDespacho([fila(null)], false)).toBe("SIN_CLIENTE");
    expect(clasificarDespacho([fila("SIN CODIGO")], false)).toBe("SIN_CLIENTE");
    expect(clasificarDespacho([fila("1112 - CBA", true)], false)).toBe("CON_REMITO");
    expect(clasificarDespacho([], false)).toBe("NO_ENCONTRADO");
    expect(clasificarDespacho([fila("1112 - CBA")], true)).toBe("EN_OTRO_PLAN");
  });

  it("prePorContenedor agrupa la lista completa por número limpio", () => {
    const m = prePorContenedor([
      { palletId: 1, numero: "CI1", clienteNombre: "1112 - CBA", remito_generado: false },
      { palletId: 2, numero: "<b>ci2</b>", clienteNombre: "1200 - LINIERS" },
      { palletId: 3, numero: null },
    ]);
    expect([...m.keys()]).toEqual(["CI1", "CI2"]);
    expect(m.get("CI2")?.[0]?.cliente).toBe("1200 - LINIERS");
  });

  const cont = (n: number, cliente: string): ContenedorValidado => ({
    contenedor: `CI${n}`,
    validacion: "LISTO",
    clienteActual: cliente,
    unidades: 1,
    remito: null,
    otroPlan: null,
    estadoWms: null,
    correccion: null,
  });

  it("armarPlanesDespacho: uno con todo, partido de a 100", () => {
    const lista = Array.from({ length: 230 }, (_, i) => cont(i, i % 2 ? "1112 - CBA" : "1200 - LINIERS"));
    const planes = armarPlanesDespacho("Curva R", lista, false);
    expect(planes.map((p) => [p.nombre, p.contenedores.length])).toEqual([
      ["Curva R (1/3)", 100],
      ["Curva R (2/3)", 100],
      ["Curva R (3/3)", 30],
    ]);
    expect(planes[0]?.local).toBeNull();
  });

  it("armarPlanesDespacho: uno por local, ordenado por código", () => {
    const planes = armarPlanesDespacho("Curva R", [cont(1, "1200 - LINIERS"), cont(2, "1112 - CBA"), cont(3, "1200 - LINIERS")], true);
    expect(planes.map((p) => [p.nombre, p.contenedores.length, p.local?.codigo])).toEqual([
      ["Curva R · 1112 - CBA", 1, "1112"],
      ["Curva R · 1200 - LINIERS", 2, "1200"],
    ]);
  });
});
