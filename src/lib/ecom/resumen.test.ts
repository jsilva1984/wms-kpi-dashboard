import { describe, expect, it } from "vitest";

import { metricasResumenEcom } from "@/lib/ecom/resumen";
import type { TotalesResumenEcom } from "@/schemas/ecom/ecom";

function totales(p: Partial<TotalesResumenEcom>): TotalesResumenEcom {
  return {
    uni: 0,
    pick: 0,
    sep: 0,
    canceladasCliente: 0,
    canceladasSinStock: 0,
    pedidos: 0,
    ...p,
  };
}

describe("metricasResumenEcom", () => {
  const t = totales({
    uni: 100,
    pick: 60,
    sep: 40,
    canceladasCliente: 10,
    canceladasSinStock: 5,
    pedidos: 7,
  });
  const m = metricasResumenEcom(t);

  it("pendientes según §7.1", () => {
    expect(m.pendPick).toBe(30);
    expect(m.pendSep).toBe(45);
  });

  it("identidad: Total = Pick + PendPick + CanceladasCliente", () => {
    expect(t.pick + m.pendPick + t.canceladasCliente).toBe(t.uni);
  });

  it("identidad: Total = Sep + PendSep + CanceladasCliente + CanceladasSinStock", () => {
    expect(t.sep + m.pendSep + t.canceladasCliente + t.canceladasSinStock).toBe(t.uni);
  });

  it("eficiencias y % cancelaciones sobre uni", () => {
    expect(m.eficPick).toBe(60);
    expect(m.eficSep).toBe(40);
    expect(m.porcentajeCancelaciones).toBe(5);
  });

  it("pendientes que serían negativos quedan en 0", () => {
    const r = metricasResumenEcom(
      totales({ uni: 10, pick: 8, sep: 9, canceladasCliente: 5, canceladasSinStock: 3 }),
    );
    expect(r.pendPick).toBe(0);
    expect(r.pendSep).toBe(0);
  });

  it("uni = 0 → todo 0 (sin NaN)", () => {
    expect(metricasResumenEcom(totales({}))).toEqual({
      pendPick: 0,
      pendSep: 0,
      eficPick: 0,
      eficSep: 0,
      porcentajeCancelaciones: 0,
    });
  });

  it("acepta filas de marca/canal (campos extra)", () => {
    const fila = { ...totales({ uni: 4, pick: 2, sep: 1 }), canal: "MELI" as const };
    expect(metricasResumenEcom(fila)).toMatchObject({ pendPick: 2, pendSep: 3, eficPick: 50 });
  });
});
