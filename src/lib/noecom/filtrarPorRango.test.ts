import { describe, expect, it } from "vitest";

import { fechaEnFiltro, filtrarPorRango } from "@/lib/noecom/filtrarPorRango";

const filas = [
  { id: 1, fecha: "2026-12-01" },
  { id: 2, fecha: "2026-12-05" },
  { id: 3, fecha: "2026-12-07" },
  { id: 4, fecha: null },
];

const ids = (xs: { id: number }[]): number[] => xs.map((x) => x.id);

describe("filtrarPorRango", () => {
  it("todos: devuelve todo, incluidas las filas sin fecha", () => {
    expect(ids(filtrarPorRango(filas, { tipo: "todos" }))).toEqual([1, 2, 3, 4]);
  });

  it("rango: inclusivo en ambos extremos y sin las filas sin fecha", () => {
    expect(
      ids(filtrarPorRango(filas, { tipo: "rango", desde: "2026-12-01", hasta: "2026-12-05" })),
    ).toEqual([1, 2]);
  });

  it("fecha puntual: solo esa fecha", () => {
    expect(ids(filtrarPorRango(filas, { tipo: "fecha", fecha: "2026-12-07" }))).toEqual([3]);
  });

  it("semana: domingo a sábado inclusivo, sin las filas sin fecha", () => {
    // Semana 06/12/2026 (domingo) – 12/12/2026 (sábado).
    expect(
      ids(filtrarPorRango(filas, { tipo: "semana", desde: "2026-12-06", hasta: "2026-12-12" })),
    ).toEqual([3]);
  });

  it("una fila sin fecha queda afuera de cualquier filtro que no sea 'todos'", () => {
    expect(fechaEnFiltro(null, { tipo: "rango", desde: "0000-01-01", hasta: "9999-12-31" })).toBe(false);
    expect(fechaEnFiltro(null, { tipo: "semana", desde: "0000-01-01", hasta: "9999-12-31" })).toBe(false);
    expect(fechaEnFiltro(null, { tipo: "fecha", fecha: "2026-12-01" })).toBe(false);
    expect(fechaEnFiltro(null, { tipo: "todos" })).toBe(true);
  });

  it("no muta la entrada", () => {
    const copia = [...filas];
    filtrarPorRango(filas, { tipo: "fecha", fecha: "2026-12-01" });
    expect(filas).toEqual(copia);
  });
});
