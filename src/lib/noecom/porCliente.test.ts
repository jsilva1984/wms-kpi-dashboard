import { describe, expect, it } from "vitest";

import { agruparPorCliente } from "@/lib/noecom/porCliente";
import type { FilaPorCliente } from "@/schemas/noecom/noecom";

const A = "11111111-1111-4111-8111-111111111111";

function fila(
  p: Partial<FilaPorCliente> & Pick<FilaPorCliente, "pedido" | "tienda" | "grupoCliente">,
): FilaPorCliente {
  return {
    nombrePedido: null,
    cliente: `Cliente ${p.tienda}`,
    canal: "MAYORISTA",
    grupo: "REMERAS",
    tipoPedido: "STD",
    marcaId: A,
    fecha: "2026-12-07",
    tiendasPedido: 1,
    uni: 0,
    pick: 0,
    sep: 0,
    ...p,
  };
}

describe("agruparPorCliente", () => {
  it("un pedido con tiendas en dos grupos aparece en los dos, cada uno con sus unidades", () => {
    const r = agruparPorCliente([
      fila({ pedido: "100", tienda: "T1", grupoCliente: "Lunes Propios", tiendasPedido: 2, uni: 10 }),
      fila({ pedido: "100", tienda: "T2", grupoCliente: "Martes Propios", tiendasPedido: 2, uni: 4 }),
    ]);
    expect(r.map((g) => [g.grupoCliente, g.uni, g.pedidos])).toEqual([
      ["Lunes Propios", 10, 1],
      ["Martes Propios", 4, 1],
    ]);
    expect(r[0].tiendas[0].pedidos[0]).toMatchObject({ pedido: "100", tiendasPedido: 2 });
  });

  it("sumas en cada nivel y grupos de mercadería alfabéticos", () => {
    const [g] = agruparPorCliente([
      fila({ pedido: "100", tienda: "T1", grupoCliente: "Lunes Propios", grupo: "REMERAS", uni: 5, pick: 2, sep: 1 }),
      fila({ pedido: "100", tienda: "T1", grupoCliente: "Lunes Propios", grupo: "BUZOS", uni: 3, pick: 3, sep: 3 }),
      fila({ pedido: "100", tienda: "T1", grupoCliente: "Lunes Propios", grupo: "BUZOS", uni: 1, pick: 0, sep: 0 }),
    ]);
    const tienda = g.tiendas[0];
    const pedido = tienda.pedidos[0];
    expect(pedido.grupos).toEqual([
      { grupo: "BUZOS", uni: 4, pick: 3, sep: 3 },
      { grupo: "REMERAS", uni: 5, pick: 2, sep: 1 },
    ]);
    expect([pedido.uni, pedido.pick, pedido.sep]).toEqual([9, 5, 4]);
    expect([tienda.uni, tienda.pick, tienda.sep]).toEqual([9, 5, 4]);
    expect([g.uni, g.pick, g.sep]).toEqual([9, 5, 4]);
  });

  it("orden de grupos: por día (lunes→viernes, Franquicias N = N+1), luego sin día alfabéticos, al final sin grupo", () => {
    const r = agruparPorCliente([
      fila({ pedido: "1", tienda: "T1", grupoCliente: null }),
      fila({ pedido: "2", tienda: "T2", grupoCliente: "Zona Sur" }),
      fila({ pedido: "3", tienda: "T3", grupoCliente: "Viernes Propios 1" }),
      fila({ pedido: "4", tienda: "T4", grupoCliente: "Especiales" }),
      fila({ pedido: "5", tienda: "T5", grupoCliente: "Franquicias 2" }),
      fila({ pedido: "6", tienda: "T6", grupoCliente: "Lunes Propios" }),
      fila({ pedido: "7", tienda: "T7", grupoCliente: "Miercoles Propios" }),
    ]);
    expect(r.map((g) => g.grupoCliente)).toEqual([
      "Lunes Propios",
      "Franquicias 2",
      "Miercoles Propios",
      "Viernes Propios 1",
      "Especiales",
      "Zona Sur",
      null,
    ]);
    expect(r.map((g) => g.dia)).toEqual([1, 3, 3, 5, null, null, null]);
  });

  it("tiendas por mayor pendiente de separación; desempate por nombre de cliente", () => {
    const [g] = agruparPorCliente([
      fila({ pedido: "1", tienda: "T1", cliente: "Beta", grupoCliente: "Lunes Propios", uni: 10, sep: 8 }),
      fila({ pedido: "2", tienda: "T2", cliente: "Zeta", grupoCliente: "Lunes Propios", uni: 10, sep: 0 }),
      fila({ pedido: "3", tienda: "T3", cliente: "Alfa", grupoCliente: "Lunes Propios", uni: 2, sep: 0 }),
    ]);
    // pendSep: T2 = 10, T1 = 2, T3 = 2 (empate → Alfa antes que Beta).
    expect(g.tiendas.map((t) => t.tienda)).toEqual(["T2", "T3", "T1"]);
  });

  it("pedidos del más viejo al más nuevo (sin fecha al final); desempate por N° pedido", () => {
    const [g] = agruparPorCliente([
      fila({ pedido: "30", tienda: "T1", grupoCliente: "Lunes Propios", fecha: "2026-12-07" }),
      fila({ pedido: "20", tienda: "T1", grupoCliente: "Lunes Propios", fecha: null }),
      fila({ pedido: "12", tienda: "T1", grupoCliente: "Lunes Propios", fecha: "2026-12-01" }),
      fila({ pedido: "9", tienda: "T1", grupoCliente: "Lunes Propios", fecha: "2026-12-01" }),
    ]);
    expect(g.tiendas[0].pedidos.map((p) => p.pedido)).toEqual(["9", "12", "30", "20"]);
  });

  describe("filtro de avance por tienda", () => {
    const filas = [
      // T1 completa (pick y sep al 100%).
      fila({ pedido: "1", tienda: "T1", grupoCliente: "Lunes Propios", uni: 5, pick: 5, sep: 5 }),
      // T2 pendiente: un pedido completo y otro no → la TIENDA no está completa.
      fila({ pedido: "2", tienda: "T2", grupoCliente: "Lunes Propios", uni: 3, pick: 3, sep: 3 }),
      fila({ pedido: "3", tienda: "T2", grupoCliente: "Lunes Propios", uni: 3, pick: 3, sep: 1 }),
      // Grupo solo con una tienda completa.
      fila({ pedido: "4", tienda: "T3", grupoCliente: "Martes Propios", uni: 1, pick: 1, sep: 1 }),
    ];

    it("todas", () => {
      expect(agruparPorCliente(filas, "todas").map((g) => g.tiendas.length)).toEqual([2, 1]);
    });

    it("pendientes: solo tiendas con algo pendiente; los grupos sin tiendas no aparecen", () => {
      const r = agruparPorCliente(filas, "pendientes");
      expect(r.map((g) => g.grupoCliente)).toEqual(["Lunes Propios"]);
      expect(r[0].tiendas.map((t) => t.tienda)).toEqual(["T2"]);
      // Sumas y pedidos del grupo recalculados sobre lo que quedó.
      expect([r[0].uni, r[0].sep, r[0].pedidos]).toEqual([6, 4, 2]);
    });

    it("completas: pendiente de pick y de sep en 0", () => {
      const r = agruparPorCliente(filas, "completas");
      expect(r.map((g) => [g.grupoCliente, g.tiendas.map((t) => t.tienda)])).toEqual([
        ["Lunes Propios", ["T1"]],
        ["Martes Propios", ["T3"]],
      ]);
    });
  });

  it("pedidos de un grupo = pedidos distintos entre todas sus tiendas", () => {
    const [g] = agruparPorCliente([
      fila({ pedido: "100", tienda: "T1", grupoCliente: "Lunes Propios", tiendasPedido: 2, uni: 1 }),
      fila({ pedido: "100", tienda: "T2", grupoCliente: "Lunes Propios", tiendasPedido: 2, uni: 1 }),
      fila({ pedido: "200", tienda: "T2", grupoCliente: "Lunes Propios", uni: 1 }),
    ]);
    expect(g.tiendas).toHaveLength(2);
    expect(g.pedidos).toBe(2);
  });

  it("sin filas → árbol vacío", () => {
    expect(agruparPorCliente([], "todas")).toEqual([]);
  });
});
