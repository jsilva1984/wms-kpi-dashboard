import { describe, expect, it } from "vitest";

import { PedidoEnRevisionSchema } from "@/schemas/planificacion/revision";

import {
  aPedidoEnRevision,
  mensajePedidoEnRevision,
  ordenarRevision,
  primerPedidoEnRevision,
  separarPorRevision,
} from "./revision";

const fila = (pedido: string, grupo = "G1") => ({ pedido, grupo, tienda: "T1" });

describe("separarPorRevision", () => {
  it("sin pedidos en revisión devuelve todo y 0 ocultas", () => {
    const filas = [fila("A"), fila("B")];
    const r = separarPorRevision(filas, new Set());
    expect(r.visibles).toEqual(filas);
    expect(r.ocultas).toBe(0);
    expect(r.visibles).not.toBe(filas);
  });

  it("oculta todas las líneas de un pedido en revisión y las cuenta", () => {
    const filas = [fila("A", "G1"), fila("B"), fila("A", "G2"), fila("C")];
    const r = separarPorRevision(filas, new Set(["A"]));
    expect(r.visibles.map((f) => f.pedido)).toEqual(["B", "C"]);
    expect(r.ocultas).toBe(2);
  });

  it("compara exacto (no recorta ni ignora mayúsculas)", () => {
    const r = separarPorRevision([fila("a1"), fila("A1")], new Set(["A1"]));
    expect(r.visibles.map((f) => f.pedido)).toEqual(["a1"]);
    expect(r.ocultas).toBe(1);
  });

  it("pedidos en revisión que no están en la foto no cambian nada", () => {
    const r = separarPorRevision([fila("A")], new Set(["Z"]));
    expect(r.ocultas).toBe(0);
    expect(r.visibles).toHaveLength(1);
  });
});

describe("primerPedidoEnRevision", () => {
  it("devuelve el primero en el orden de las líneas", () => {
    expect(primerPedidoEnRevision([fila("A"), fila("B"), fila("C")], new Set(["C", "B"]))).toBe("B");
  });
  it("null si ninguno está en revisión", () => {
    expect(primerPedidoEnRevision([fila("A")], new Set(["B"]))).toBeNull();
    expect(primerPedidoEnRevision([], new Set(["B"]))).toBeNull();
  });
});

describe("mensajePedidoEnRevision", () => {
  it("nombra el pedido", () => {
    expect(mensajePedidoEnRevision("123")).toBe("El pedido 123 está en revisión: sacalo de revisión para planificarlo.");
  });
});

describe("aPedidoEnRevision / ordenarRevision", () => {
  it("mapea la fila al contrato con fecha ISO", () => {
    const p = aPedidoEnRevision({ pedido: "A", motivo: null, creado_por_email: "x@y.z", creado_en: "2026-12-18T07:00:00-03:00" });
    expect(p).toEqual({ pedido: "A", motivo: null, creadoPor: "x@y.z", creadoEn: "2026-12-18T10:00:00.000Z" });
    expect(PedidoEnRevisionSchema.safeParse(p).success).toBe(true);
  });

  it("ordena más nuevos primero y desempata por pedido", () => {
    const base = { motivo: null, creadoPor: null };
    const lista = ordenarRevision([
      { ...base, pedido: "B", creadoEn: "2026-12-17T10:00:00.000Z" },
      { ...base, pedido: "C", creadoEn: "2026-12-18T10:00:00.000Z" },
      { ...base, pedido: "A", creadoEn: "2026-12-17T10:00:00.000Z" },
    ]);
    expect(lista.map((p) => p.pedido)).toEqual(["C", "A", "B"]);
  });
});
