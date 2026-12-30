import { describe, expect, it } from "vitest";

import type { FilaKpi, GuiaKpi } from "@/schemas/expedicion/kpiControlGuias";

import { evolucionDe, excelKpi, mesAnterior, mesesDe, nombrePeriodo, ordenarKpi, resumirKpi, TODOS } from "./kpiControlGuias";

const fila = (cambios: Partial<FilaKpi> = {}): FilaKpi => ({
  mes: "2026-12",
  usuario: "Ana Pérez",
  guias: 10,
  conTiempo: 10,
  incompletas: 0,
  bultos: 200,
  minutos: 40,
  largos: { guias: 0, bultos: 0, minutos: 0 },
  ...cambios,
});

const CON_LARGO = fila({ guias: 12, conTiempo: 11, bultos: 212, minutos: 345, largos: { guias: 1, bultos: 12, minutos: 305 } });

describe("resumirKpi", () => {
  it("deja los controles largos fuera del tiempo pero cuenta sus guías y bultos", () => {
    const { total } = resumirKpi([CON_LARGO], "2026-12", true);
    expect(total).toMatchObject({ guias: 12, enCurso: 1, bultos: 212, minutos: 40, largos: 1, minutosPorGuia: 4, segundosPorBulto: 12 });
    expect(total.bultosPorGuia).toBeCloseTo(212 / 11);
  });

  it("los incluye si se pide", () => {
    const { total } = resumirKpi([CON_LARGO], "2026-12", false);
    expect(total.minutos).toBe(345);
    expect(total.minutosPorGuia).toBeCloseTo(345 / 11);
    expect(total.segundosPorBulto).toBeCloseTo((345 * 60) / 212);
  });

  it("une a la misma persona con y sin tildes, con el mismo nombre en todos los meses", () => {
    const filas = [
      fila({ mes: "2026-11", usuario: "Gabriela Roldan", guias: 3 }),
      fila({ usuario: "Gabriela Roldan", guias: 4 }),
      fila({ usuario: "Gabriela Roldán", guias: 5 }),
    ];
    expect(resumirKpi(filas, "2026-12", true).usuarios).toMatchObject([{ usuario: "Gabriela Roldán", guias: 9 }]);
    expect(resumirKpi(filas, "2026-11", true).usuarios).toMatchObject([{ usuario: "Gabriela Roldán", guias: 3 }]);
    expect(resumirKpi(filas, TODOS, true).total.guias).toBe(12);
  });

  it("sin controles terminados no divide por cero", () => {
    const { total } = resumirKpi([fila({ guias: 1, conTiempo: 0, bultos: 0, minutos: 0 })], "2026-12", true);
    expect(total).toMatchObject({ enCurso: 1, minutosPorGuia: null, bultosPorGuia: null, segundosPorBulto: null });
  });
});

it("evolución: un lugar por mes, null donde no controló", () => {
  const filas = [fila({ mes: "2026-11", usuario: "Otro" }), fila()];
  expect(evolucionDe(filas, "ana perez", true).map((e) => [e.mes, e.metricas?.guias ?? null])).toEqual([["2026-11", null], ["2026-12", 10]]);
});

it("meses", () => {
  expect(mesesDe([fila(), fila({ mes: "2026-09" }), fila()])).toEqual(["2026-09", "2026-12"]);
  expect(mesAnterior("2027-01")).toBe("2026-12");
  expect(mesAnterior("2026-10")).toBe("2026-09");
  expect(nombrePeriodo("2026-12")).toBe("Diciembre 2026");
});

it("ordenar deja los que no tienen dato al final en los dos sentidos", () => {
  const { usuarios } = resumirKpi(
    [fila({ usuario: "A", minutos: 10 }), fila({ usuario: "B", conTiempo: 0, bultos: 0, minutos: 0 }), fila({ usuario: "C", minutos: 90 })],
    TODOS,
    true,
  );
  const nombres = (asc: boolean) => ordenarKpi(usuarios, "minutosPorGuia", asc).map((u) => u.usuario);
  expect(nombres(true)).toEqual(["A", "C", "B"]);
  expect(nombres(false)).toEqual(["C", "A", "B"]);
});

it("Excel: tres hojas, total al pie y marca lo que no entra en el tiempo", () => {
  const guia = (cambios: Partial<GuiaKpi>): GuiaKpi => ({
    hojaId: 1420,
    hojaFecha: "2026-12-10",
    local: { codigo: "1011", nombre: "UNICENTER" },
    usuario: "ana perez",
    resultado: "completo",
    escaneados: 12,
    esperados: 12,
    iniciadoEn: "2026-12-10T18:00:00Z",
    finalizadoEn: "2026-12-10T18:07:30Z",
    ...cambios,
  });
  const guias = [guia({}), guia({ finalizadoEn: "2026-12-10T23:05:00Z" }), guia({ resultado: null, finalizadoEn: null })];
  const [resumen, detalle, criterios] = excelKpi(resumirKpi([CON_LARGO], "2026-12", true), guias, "2026-12", true);
  expect(resumen?.filas.at(-1)?.slice(0, 7)).toEqual(["Total", 12, 11, 0, 1, 212, 40]);
  expect(detalle?.filas.slice(1).map((f) => [f[4], f[5], f[10], f[11]])).toEqual([
    ["Ana Pérez", "Completo", 7.5, "Sí"],
    ["Ana Pérez", "Completo", 305, "No"],
    ["Ana Pérez", "En curso", null, "No"],
  ]);
  expect(criterios?.filas[1]?.[1]).toContain("Diciembre 2026");
});
