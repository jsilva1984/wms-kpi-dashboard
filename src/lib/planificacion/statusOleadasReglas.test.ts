import { describe, expect, it } from "vitest";

import { armarOleadas, AvanceWmsSchema, estadoDe, porcentaje } from "@/lib/planificacion/statusOleadasReglas";

const u = (requeridas: number, pickeadas: number, separadas: number) => ({ requeridas, pickeadas, separadas });
const fila = (pickingId: number, piso: number, r: number, p: number, s: number, tipo_orden = "REP") => ({
  pickingId, piso, requeridas: r, pickeadas: p, separadas: s, tipo_orden, nombre: `${pickingId}-X`, fecha: "2026-12-28", avance_finishing: "NaN",
});

describe("estadoDe", () => {
  it("sale de las unidades y no del estado del WMS", () => {
    expect(estadoDe(u(98, 0, 0), "PI_PENDIENTE")).toBe("sin_empezar");
    expect(estadoDe(u(99, 21, 0), "PI_EN_PREPARACION")).toBe("en_picking");
    expect(estadoDe(u(2053, 412, 111), "PI_FINISHING_PREP")).toBe("picking_y_separacion");
    // 128840: PI_FINISHING con el piso 3 sin pickear.
    expect(estadoDe(u(87, 10, 10), "PI_FINISHING")).toBe("falta_pickear");
    expect(estadoDe(u(24, 24, 0), "PI_FINISHING")).toBe("en_separacion");
    expect(estadoDe(u(41, 41, 41), "PI_FINISHING")).toBe("terminada");
  });

  it("finalizada en el WMS: con faltante solo si no queda nada por separar", () => {
    expect(estadoDe(u(3, 0, 0), "PI_FINALIZADO")).toBe("cerrada_con_faltante");
    expect(estadoDe(u(2, 1, 1), "PI_FINALIZADO")).toBe("cerrada_con_faltante");
    expect(estadoDe(u(99, 99, 14), "PI_FINALIZADO")).toBe("en_separacion");
    expect(estadoDe(u(10, 9, 3), "PI_FINALIZADO")).toBe("picking_y_separacion");
  });
});

describe("porcentaje", () => {
  it("no llega a 100 si falta una unidad", () => {
    expect(porcentaje(2824, 2834)).toBe(99);
    expect(porcentaje(999, 1000)).toBe(99);
    expect(porcentaje(41, 41)).toBe(100);
    expect(porcentaje(0, 0)).toBeNull();
  });
});

describe("armarOleadas", () => {
  const avance = AvanceWmsSchema.parse([fila(128840, 3, 77, 0, 0), fila(128840, 1, 10, 10, 10), fila(128825, 1, 4, 4, 0, "ECOM"), fila(128850, 2, 5, 0, 0)]);
  const olas = [{ pickingId: 128840, estado: "PI_FINISHING", pedidos: 4 }];

  it("suma los pisos en una sola cabecera, ordenados, y trae estado y pedidos", () => {
    const [nueva, ola] = armarOleadas(avance, olas, ["noecom"]);
    expect(nueva).toMatchObject({ pickingId: 128850, pedidos: null, estado: "sin_empezar" });
    expect(ola).toMatchObject({ pickingId: 128840, requeridas: 87, pickeadas: 10, separadas: 10, pedidos: 4, estado: "falta_pickear" });
    expect(ola!.pisos.map((p) => p.piso)).toEqual([1, 3]);
  });

  it("devuelve solo los tipos permitidos", () => {
    expect(armarOleadas(avance, olas, ["ecom"]).map((o) => o.pickingId)).toEqual([128825]);
    expect(armarOleadas(avance, olas, [])).toEqual([]);
  });
});
