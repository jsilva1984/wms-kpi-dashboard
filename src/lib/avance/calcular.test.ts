import { describe, expect, it } from "vitest";

import { calcularAvance, diasHabilesEntre, esDiaHabil, esNumeroCiChk } from "@/lib/avance/calcular";

describe("días hábiles", () => {
  const feriados = new Set(["2026-12-08"]);
  it("lun–vie sin feriados", () => {
    expect(esDiaHabil("2026-12-12", feriados)).toBe(false); // sábado
    expect(esDiaHabil("2026-12-08", feriados)).toBe(false); // feriado
    expect(esDiaHabil("2026-12-09", feriados)).toBe(true);
    expect(diasHabilesEntre("2026-12-07", "2026-12-13", feriados)).toBe(4);
    expect(diasHabilesEntre("2026-12-13", "2026-12-07", feriados)).toBe(0);
  });
});

describe("calcularAvance", () => {
  // Plan de 2 semanas (10 días hábiles, uno feriado → 9), hoy miércoles de la 1.ª semana.
  const r = calcularAvance({
    fechaInicio: "2026-12-07",
    fechaFin: "2026-12-18",
    totalAProcesar: 1000,
    procesoInicial: 100,
    feriados: new Set(["2026-12-08"]),
    hoy: "2026-12-09",
    produccion: new Map([
      ["2026-12-04", 999], // antes del inicio: no cuenta
      ["2026-12-07", 80],
      ["2026-12-08", 30], // feriado: cuenta en avance real, no en producción actual
      ["2026-12-09", 120],
    ]),
  });

  it("tabla del plan", () => {
    expect(r.tabla.paraProcesar).toBe(900);
    expect(r.tabla.diasHabilesPlan).toBe(9);
    expect(r.tabla.necesidadPorDia).toBe(100);
    // Hábiles transcurridos: 07 y 09 → (80 + 120) / 2.
    expect(r.tabla.produccionActual).toBe(100);
    expect(r.tabla.diferencia).toBe(0);
  });

  it("tarjetas", () => {
    expect(r.tarjetas.diasHabilesTranscurridos).toBe(2);
    expect(r.tarjetas.avanceIdeal).toBe(200);
    expect(r.tarjetas.avanceReal).toBe(230);
    expect(r.tarjetas.pctAvance).toBeCloseTo(23);
    expect(r.tarjetas.unidadesPendientes).toBe(-30);
    expect(r.produccionPorDia.map((d) => d.fecha)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });

  it("sin días hábiles no divide por cero", () => {
    const x = calcularAvance({
      fechaInicio: "2026-12-12",
      fechaFin: "2026-12-13",
      totalAProcesar: 0,
      procesoInicial: 0,
      feriados: new Set(),
      hoy: "2026-12-10",
      produccion: new Map(),
    });
    expect(x.tabla.necesidadPorDia).toBe(0);
    expect(x.tabla.produccionActual).toBe(0);
    expect(x.tarjetas.pctAvance).toBe(0);
  });
});

describe("esNumeroCiChk", () => {
  it("solo CI_CHK_VER / CI_CHK_INV con sufijo opcional", () => {
    expect(esNumeroCiChk("CI_CHK_VER")).toBe(true);
    expect(esNumeroCiChk("ci_chk_inv_2")).toBe(true);
    expect(esNumeroCiChk("CI_CHK_OTO")).toBe(false);
    expect(esNumeroCiChk("CI_CHK_VERANO")).toBe(false);
    expect(esNumeroCiChk("CI_CQQ_VER")).toBe(false);
  });
});
