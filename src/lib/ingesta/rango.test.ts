import { describe, expect, it } from "vitest";

import { desdeParaDias, diasAtrasParaLectura, etiquetaRango } from "@/lib/ingesta/rango";
import { DIAS_INGESTA } from "@/schemas/ingesta/ingesta";

describe("diasAtrasParaLectura", () => {
  it("30 días mantiene la lectura de DIAS_INGESTA", () => {
    expect(diasAtrasParaLectura(30)).toBe(DIAS_INGESTA);
  });

  it("7 y 14 leen desde hoy − (dias − 1)", () => {
    expect(diasAtrasParaLectura(7)).toBe(6);
    expect(diasAtrasParaLectura(14)).toBe(13);
  });
});

describe("desdeParaDias", () => {
  it("7 días incluye hoy: 7 días de calendario", () => {
    expect(desdeParaDias(7, "2026-12-10")).toBe("2026-12-04");
  });

  it("14 días", () => {
    expect(desdeParaDias(14, "2026-12-10")).toBe("2026-11-27");
  });

  it("30 días = hoy − DIAS_INGESTA (igual que antes)", () => {
    expect(desdeParaDias(30, "2026-12-10")).toBe("2026-11-10");
  });

  it("cruza meses y años", () => {
    expect(desdeParaDias(7, "2027-01-03")).toBe("2026-12-28");
    expect(desdeParaDias(14, "2024-03-05")).toBe("2024-02-21"); // año bisiesto
  });
});

describe("etiquetaRango", () => {
  it("describe cada rango", () => {
    expect(etiquetaRango(7)).toBe("de la última semana");
    expect(etiquetaRango(14)).toBe("de los últimos 14 días");
    expect(etiquetaRango(30)).toBe("del último mes");
  });
});
