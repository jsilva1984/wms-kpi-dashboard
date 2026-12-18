import { describe, expect, it } from "vitest";

import { AsignarLoteResultadoSchema } from "@/schemas/maestros/lote";

import {
  clasificarAsignacion,
  enTandas,
  mensajeAsignarLote,
  mensajeQuitarLote,
  mensajeRemaLote,
  pedidosAGuardar,
  separarRema,
} from "./lote";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const G3 = "33333333-3333-4333-8333-333333333333";
const nombres = new Map([
  [G1, "Lunes Propios"],
  [G2, "Franquicias 1"],
]);

describe("enTandas", () => {
  it("parte en tandas de n respetando el orden", () => {
    expect(enTandas([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it("vacío → sin tandas; n inválido se lleva a 1", () => {
    expect(enTandas([], 200)).toEqual([]);
    expect(enTandas([1, 2], 0)).toEqual([[1], [2]]);
  });
  it("por defecto 200", () => {
    const xs = Array.from({ length: 450 }, (_, i) => i);
    expect(enTandas(xs).map((t) => t.length)).toEqual([200, 200, 50]);
  });
});

describe("separarRema", () => {
  it("separa nuevos de ya marcados, sin repetidos y en orden", () => {
    expect(separarRema(["A", "B", "A", "C"], new Set(["B"]))).toEqual({ agregados: ["A", "C"], yaEstaban: ["B"] });
  });
  it("mensaje", () => {
    expect(mensajeRemaLote(2, 1)).toBe("2 pedidos marcados como REMA; 1 ya estaba marcado.");
    expect(mensajeRemaLote(1, 0)).toBe("1 pedido marcado como REMA.");
    expect(mensajeRemaLote(0, 3)).toBe("No se marcó ningún pedido nuevo como REMA; 3 ya estaban marcados.");
  });
});

describe("clasificarAsignacion", () => {
  const existentes = new Set(["P1", "P2", "P3", "P4", "P5"]);
  const actual = new Map([
    ["P2", G1],
    ["P3", G2],
    ["P4", G3],
    ["X9", G2],
  ]);

  it("clasifica en nuevos, yaEnGrupo, enOtroGrupo y noExisten", () => {
    const r = clasificarAsignacion(["P1", "P2", "P3", "P4", "X9", "Z0", "P1"], existentes, actual, G1, nombres);
    expect(r).toEqual({
      nuevos: ["P1"],
      yaEnGrupo: ["P2"],
      enOtroGrupo: [
        { pedido: "P3", grupo: "Franquicias 1" },
        { pedido: "P4", grupo: G3 },
      ],
      noExisten: ["X9", "Z0"],
      guardados: 0,
    });
    expect(AsignarLoteResultadoSchema.safeParse(r).success).toBe(true);
  });

  it("pedidosAGuardar: nuevos y, con reasignar, también los de otro grupo", () => {
    const r = clasificarAsignacion(["P1", "P3", "P5"], existentes, actual, G1, nombres);
    expect(pedidosAGuardar(r, false)).toEqual(["P1", "P5"]);
    expect(pedidosAGuardar(r, true)).toEqual(["P1", "P5", "P3"]);
  });

  it("mensaje resume lo que pasó", () => {
    const r = { ...clasificarAsignacion(["P1", "P2", "P3", "Z0"], existentes, actual, G1, nombres), guardados: 1 };
    expect(mensajeAsignarLote(r, "Lunes Propios", false)).toBe(
      "1 pedido asignado a Lunes Propios; 1 ya estaba en el grupo; 1 quedó en otro grupo (sin reasignar); 1 no existe.",
    );
    expect(mensajeAsignarLote({ ...r, guardados: 0 }, "Lunes Propios", true)).toBe(
      "No se asignó ningún pedido a Lunes Propios; 1 ya estaba en el grupo; 1 no existe.",
    );
  });
});

describe("mensajeQuitarLote", () => {
  it("con y sin grupo", () => {
    expect(mensajeQuitarLote(1, null)).toBe("Se quitó 1 asignación manual.");
    expect(mensajeQuitarLote(4, "Franquicias 1")).toBe("Se quitaron 4 asignaciones manuales del grupo Franquicias 1.");
  });
});
