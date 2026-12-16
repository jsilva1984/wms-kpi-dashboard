import { describe, expect, it } from "vitest";

import {
  clasificar,
  clientesDe,
  elegirSucursal,
  errorDeResultado,
  filtrarClientes,
  formRemitos,
  formReasignar,
  necesitaReasignar,
  palletDelContenedor,
  parsearContenedores,
  preDelContenedor,
} from "@/lib/predespacho/logica";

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
