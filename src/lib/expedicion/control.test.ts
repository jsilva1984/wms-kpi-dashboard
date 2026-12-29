import { describe, expect, it } from "vitest";

import { MAX_LECTURAS_POR_ENVIO, type BultoControl, type Lectura } from "@/schemas/expedicion/controlBultos";

import {
  codigoAInformar,
  contarEscaneados,
  faltantes,
  leerCola,
  marcarEscaneados,
  MS_SIN_VER,
  ordenarBultos,
  resolverLectura,
  siguienteTanda,
  sinConfirmadas,
} from "./control";

const bulto = (codigo: string, escaneado = false): BultoControl => ({
  codigo,
  tipo: "guia",
  referencia: "111902",
  escaneado,
});

const lectura = (n: number): Lectura => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  codigo: `C${n}`,
  leidoEn: "2026-12-29T12:00:00.000Z",
});

const codigos = (bultos: readonly BultoControl[]) => bultos.map((b) => b.codigo);

describe("resolverLectura", () => {
  const bultos = [bulto("Caja-1"), bulto("CAJA-2", true)];

  it("distingue nuevo, repetido y ajeno sin mirar mayúsculas ni espacios", () => {
    expect(resolverLectura(bultos, " caja-1 ")).toBe("nuevo");
    expect(resolverLectura(bultos, "caja-2")).toBe("repetido");
    expect(resolverLectura(bultos, "CAJA-3")).toBe("ajeno");
  });
});

describe("marcarEscaneados", () => {
  it("suma sin desmarcar y no toca el original", () => {
    const bultos = [bulto("A", true), bulto("B"), bulto("C")];
    const r = marcarEscaneados(bultos, ["b", "OTRO"]);
    expect(r.map((b) => b.escaneado)).toEqual([true, true, false]);
    expect(contarEscaneados(r)).toBe(2);
    expect(bultos[1].escaneado).toBe(false);
  });
});

describe("faltantes", () => {
  it("usa solo lo que dice el servidor", () => {
    expect(codigos(faltantes([bulto("A", true), bulto("B"), bulto("C")], ["b"]))).toEqual(["A", "C"]);
  });
});

describe("ordenarBultos", () => {
  it("pone los pendientes primero y después el último leído", () => {
    const bultos = [bulto("A", true), bulto("B", true), bulto("C"), bulto("D", true), bulto("E")];
    expect(codigos(ordenarBultos(bultos, ["d", "a"]))).toEqual(["C", "E", "A", "D", "B"]);
  });
});

describe("cola", () => {
  it("se guarda y se vuelve a leer igual", () => {
    const cola = [lectura(1), lectura(2)];
    expect(leerCola(JSON.stringify(cola))).toEqual(cola);
  });

  it("corrupta o ausente queda vacía", () => {
    expect(leerCola(null)).toEqual([]);
    expect(leerCola("{no es json")).toEqual([]);
    expect(leerCola('{"a":1}')).toEqual([]);
    expect(leerCola(JSON.stringify([lectura(1), { id: "x", codigo: "A" }]))).toEqual([]);
  });

  it("manda hasta el máximo y quita solo las confirmadas", () => {
    const cola = Array.from({ length: MAX_LECTURAS_POR_ENVIO + 2 }, (_, i) => lectura(i));
    const tanda = siguienteTanda(cola);
    expect(tanda).toHaveLength(MAX_LECTURAS_POR_ENVIO);
    expect(sinConfirmadas(cola, tanda)).toEqual(cola.slice(-2));
  });
});

describe("codigoAInformar", () => {
  it("no repite un código mientras siga en cuadro", () => {
    const vistos = new Map<string, number>();
    expect(codigoAInformar(vistos, ["A"], 0)).toBe("A");
    expect(codigoAInformar(vistos, ["A"], 1_000)).toBeNull();
    expect(codigoAInformar(vistos, ["A"], 2_000)).toBeNull();
    expect(codigoAInformar(vistos, [], 2_100)).toBeNull();
    expect(codigoAInformar(vistos, ["A"], 2_000 + MS_SIN_VER - 1)).toBeNull();
  });

  it("lo informa de nuevo después de un rato sin verlo", () => {
    const vistos = new Map<string, number>();
    codigoAInformar(vistos, ["A"], 0);
    expect(codigoAInformar(vistos, ["A"], MS_SIN_VER)).toBe("A");
  });

  it("con dos en cuadro informa el centrado y sigue recordando el otro", () => {
    const vistos = new Map<string, number>();
    expect(codigoAInformar(vistos, ["A", "B"], 0)).toBe("A");
    expect(codigoAInformar(vistos, ["B", "A"], 1_000)).toBe("B");
    expect(codigoAInformar(vistos, ["A", "B"], 2_000)).toBeNull();
  });
});
