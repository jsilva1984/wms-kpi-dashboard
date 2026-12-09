import { describe, expect, it } from "vitest";

import {
  canalDeOoll,
  esContableEcom,
  esContableEcomResumen,
  hoyArgentina,
  pendientesEcom,
  porcentajeCancelaciones,
  totalesResumenEcom,
  type FilaEcomRegla,
} from "@/lib/reglas/ecom";

const fila = (
  estado: string,
  uni: number,
  pick: number,
  sep: number,
  cancelado: string | null = "false",
): FilaEcomRegla => ({ estado_pedido: estado, cancelado, uni, uni_pick: pick, uni_sep: sep });

// Set chico con todos los casos que tocan las identidades.
const FILAS: FilaEcomRegla[] = [
  fila("OD_PLANIFICADA", 5, 0, 0),
  fila("OD_PICKEADA", 4, 3, 0),
  fila("OD_CANCELADA", 3, 1, 1, "true"),
  fila("OD_CARGA_CAMION", 6, 6, 4), // 2 sin stock
  fila("OD_SEPARADA", 2, 2, 2),
  fila("OD_DESPACHADO", 1, 1, 1),
  fila("OD_RECIBIDO_DEV", 2, 2, 2),
];

describe("canalDeOoll", () => {
  it("solo MELI exacto (trim, mayúsculas) es MELI; el resto INTRALOG", () => {
    expect(canalDeOoll(" meli ")).toBe("MELI");
    expect(canalDeOoll("MELI")).toBe("MELI");
    expect(canalDeOoll("ECOM")).toBe("INTRALOG");
    expect(canalDeOoll("")).toBe("INTRALOG");
    expect(canalDeOoll(null)).toBe("INTRALOG");
  });
});

describe("contables", () => {
  it("Por Fecha/Pedidos excluye canceladas (estado o flag) y estados finales", () => {
    expect(esContableEcom(fila("OD_PLANIFICADA", 1, 0, 0, " TRUE "))).toBe(false);
    expect(esContableEcom(fila("OD_CANCELADA", 1, 0, 0))).toBe(false);
    expect(esContableEcom(fila("OD_CARGA_CAMION", 1, 1, 1))).toBe(false);
    expect(esContableEcom(fila("OD_PLANIFICADA", 1, 0, 0))).toBe(true);
  });
  it("Resumen incluye canceladas y, con incluirTodos, todo", () => {
    expect(esContableEcomResumen(fila("OD_CANCELADA", 1, 0, 0, "true"))).toBe(true);
    expect(esContableEcomResumen(fila("OD_DESPACHADO", 1, 1, 1))).toBe(false);
    expect(esContableEcomResumen(fila("OD_DESPACHADO", 1, 1, 1), true)).toBe(true);
  });
});

describe("identidades del Resumen Ecom (§7.1)", () => {
  for (const incluirTodos of [false, true]) {
    it(`Total = Pick + PendPick + CancCli y Total = Sep + PendSep + CancCli + SinStock (Demanda Total = ${incluirTodos ? "Sí" : "No"})`, () => {
      const t = totalesResumenEcom(FILAS, incluirTodos);
      expect(t.pendPick).toBeGreaterThanOrEqual(0);
      expect(t.pendSep).toBeGreaterThanOrEqual(0);
      expect(t.totalPick + t.pendPick + t.canceladasPorClientes).toBe(t.totalUni);
      expect(t.totalSep + t.pendSep + t.canceladasPorClientes + t.canceladasSinStock).toBe(
        t.totalUni,
      );
    });
  }

  it("valores esperados con Demanda Total = No (sin stock da 0)", () => {
    expect(totalesResumenEcom(FILAS)).toEqual({
      totalUni: 14,
      totalPick: 5,
      totalSep: 2,
      canceladasPorClientes: 3,
      canceladasSinStock: 0,
      pendPick: 6,
      pendSep: 9,
    });
  });

  it("valores esperados con Demanda Total = Sí", () => {
    expect(totalesResumenEcom(FILAS, true)).toEqual({
      totalUni: 23,
      totalPick: 14,
      totalSep: 9,
      canceladasPorClientes: 3,
      canceladasSinStock: 2,
      pendPick: 6,
      pendSep: 9,
    });
  });

  it("los pendientes nunca son negativos", () => {
    expect(
      pendientesEcom({
        totalUni: 1,
        totalPick: 5,
        totalSep: 5,
        canceladasPorClientes: 1,
        canceladasSinStock: 1,
      }),
    ).toEqual({ pendPick: 0, pendSep: 0 });
  });
});

describe("porcentajeCancelaciones", () => {
  it("sin stock / uni × 100; 0 si uni = 0", () => {
    expect(porcentajeCancelaciones(2, 8)).toBe(25);
    expect(porcentajeCancelaciones(2, 0)).toBe(0);
  });
});

describe("hoyArgentina", () => {
  it("a las 23:30 de Argentina (02:30 UTC del día siguiente) sigue siendo el mismo día", () => {
    expect(hoyArgentina(new Date("2026-12-10T02:30:00Z"))).toBe("2026-12-09");
    expect(hoyArgentina(new Date("2026-12-10T03:30:00Z"))).toBe("2026-12-10");
  });
});
