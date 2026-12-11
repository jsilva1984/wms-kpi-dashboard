import { describe, expect, it } from "vitest";

import { grupoPedidosDesdeGrupoTienda, tiendasDestinoDesdeGrupoTienda } from "@/lib/ingesta/desdeGrupoTienda";
import type { FilaGrupoTienda } from "@/schemas/ingesta/ingesta";

const base: FilaGrupoTienda = {
  tipo: "REP",
  pedido: "254990",
  nombre_pedido: "ROPA SEMANA 50",
  grupo: "BODYS",
  sector: "N2_ALMACEN",
  uni: 0,
  uni_plan: 0,
  uni_pick: 0,
  uni_sep: 0,
  uni_pend: 0,
  seller: "CHEEKY",
  estado_pedido: "OD_PENDIENTE",
  fecha_creacion: "2026-12-08",
  ooll_asignado: null,
  es_retira: null,
  tienda: "1017",
};
const fila = (o: Partial<FilaGrupoTienda>): FilaGrupoTienda => ({ ...base, ...o });

// Caso real del 2026-12-11 (pedido 254990, grupo BODYS): grupo dio PENDIENTE 104 y PICKEADA 56.
const lineas: FilaGrupoTienda[] = [
  fila({ estado_pedido: "OD_PICKEADA", uni: 17, uni_pick: 17, tienda: "1029" }),
  fila({ uni: 47, uni_plan: 47, tienda: "1017" }),
  fila({ uni: 41, uni_plan: 41, tienda: "1200" }),
  fila({ uni: 16, uni_plan: 16, tienda: "1239" }),
  fila({ estado_pedido: "OD_PICKEADA", uni: 21, uni_pick: 21, tienda: "1253" }),
  fila({ estado_pedido: "OD_PICKEADA", uni: 13, uni_pick: 13, tienda: "1288" }),
  fila({ estado_pedido: "OD_PICKEADA", uni: 5, uni_pick: 5, tienda: "1376" }),
  fila({ grupo: "ENTERITOS", uni: 3, tienda: "1239" }),
  fila({ grupo: "ENTERITOS", estado_pedido: "OD_PICKEADA", uni: 5, tienda: "1029" }),
];

describe("grupoPedidosDesdeGrupoTienda", () => {
  it("agrega por pedido, grupo y estado sin la tienda", () => {
    const g = grupoPedidosDesdeGrupoTienda(lineas);
    expect(g.map((f) => [f.grupo, f.estado_pedido, f.uni])).toEqual([
      ["BODYS", "OD_PICKEADA", 56],
      ["BODYS", "OD_PENDIENTE", 104],
      ["ENTERITOS", "OD_PENDIENTE", 3],
      ["ENTERITOS", "OD_PICKEADA", 5],
    ]);
    expect(g[0]).not.toHaveProperty("tienda");
    expect(g[1]?.uni_plan).toBe(104);
    expect(g[0]?.uni_pick).toBe(56);
  });

  it("toma el primer sector no vacío del grupo", () => {
    const g = grupoPedidosDesdeGrupoTienda([fila({ sector: null, uni: 3 }), fila({ uni: 9, tienda: "1200" })]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ sector: "N2_ALMACEN", uni: 12 });
  });

  it("no mezcla pedidos distintos ni estados distintos", () => {
    const g = grupoPedidosDesdeGrupoTienda([fila({ uni: 1 }), fila({ pedido: "254991", uni: 2 })]);
    expect(g.map((f) => [f.pedido, f.uni])).toEqual([["254990", 1], ["254991", 2]]);
  });
});

describe("tiendasDestinoDesdeGrupoTienda", () => {
  it("agrega por pedido, tienda y estado sin el grupo", () => {
    const t = tiendasDestinoDesdeGrupoTienda(lineas);
    const de = (tienda: string, estado: string) =>
      t.find((f) => f.tiendas_destino === tienda && f.estado_pedido === estado)?.uni;
    expect(de("1029", "OD_PICKEADA")).toBe(22); // 17 BODYS + 5 ENTERITOS
    expect(de("1239", "OD_PENDIENTE")).toBe(19); // 16 + 3
    expect(t).toHaveLength(7);
    expect(t.every((f) => f.tracking_pedido === null)).toBe(true);
    expect(t.reduce((s, f) => s + f.uni, 0)).toBe(lineas.reduce((s, f) => s + f.uni, 0));
  });
});
