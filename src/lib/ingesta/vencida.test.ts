import { describe, expect, it } from "vitest";

import { MENSAJE_VENCIDA, separarVencida } from "@/lib/ingesta/vencida";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";

const base: Ejecucion = {
  id: "00000000-0000-4000-8000-000000000001",
  modulo: "noecom",
  estado: "en_curso",
  paso: "Guardando 100 filas…",
  iniciadaEn: "2026-01-01T12:00:00.000Z",
  finalizadaEn: null,
  iniciadoPorEmail: "usuario@ejemplo.com",
  filas: {},
  sellersDesconocidos: [],
  error: null,
};
const inicio = Date.parse(base.iniciadaEn);

describe("separarVencida", () => {
  it("sin ejecución en curso no devuelve nada", () => {
    expect(separarVencida(null, inicio)).toEqual({ enCurso: null, vencida: null });
  });

  it("dentro de los 10 minutos sigue en curso", () => {
    expect(separarVencida(base, inicio + 10 * 60_000)).toEqual({ enCurso: base, vencida: null });
  });

  it("pasados los 10 minutos se presenta como error", () => {
    const r = separarVencida(base, inicio + 10 * 60_000 + 1);
    expect(r.enCurso).toBeNull();
    expect(r.vencida).toMatchObject({ id: base.id, estado: "error", paso: null, error: MENSAJE_VENCIDA });
  });
});
