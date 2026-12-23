import { describe, expect, it } from "vitest";

import { agruparPorLocal } from "@/lib/ciclo/agrupar";
import { aPedidoCiclo } from "@/lib/ciclo/reglas";
import type { HechosCiclo } from "@/schemas/ciclo/ciclo";

let n = 0;
const pedido = (p: Partial<HechosCiclo> = {}) =>
  aPedidoCiclo(
    {
      tracking: `REP-1-9-${++n}`, pedido: String(n), nombre: null, tipo: "REP", marca: "CHEEKY", tienda: "1000", cliente: "LOCAL",
      grupoCliente: "Lunes Propios", mercaderia: "producto", estadoWms: "OD_PICKEADA", unidades: 10, planificadas: 10, pickeadas: 10,
      separadas: 10, pendientesOla: 0, enPreDespacho: 0, enGuia: 0, ingresoEn: "2026-12-21T09:00:00-03:00", planificadoEn: null,
      primerPickEn: null, ultimaSeparacionEn: null, despachadoEn: null, estadoGuia: null, guias: [], olas: [], cajas: [], ...p,
    },
    new Date("2026-12-23T12:00:00-03:00"),
    new Set(),
  );
const salio = (dia: string) => ({ enGuia: 10, despachadoEn: `2026-12-${dia}T18:00:00-03:00` });

describe("agruparPorLocal", () => {
  it("una cabecera por marca, tienda y día argentino de ingreso", () => {
    const r = agruparPorLocal([
      pedido(),
      pedido({ ingresoEn: "2026-12-22T02:30:00Z" }), // 21/12 23:30 en Argentina
      pedido({ ingresoEn: "2026-12-22T09:00:00-03:00" }),
      pedido({ marca: "CQQTQ" }),
    ]);
    expect(r.map((l) => [l.marca, l.fecha, l.pedidos.length]).sort()).toEqual([
      ["CHEEKY", "2026-12-21", 2],
      ["CHEEKY", "2026-12-22", 1],
      ["CQQTQ", "2026-12-21", 1],
    ]);
  });
  it("muestra la etapa más atrasada, suma unidades y toma la peor demora de los abiertos", () => {
    const [l] = agruparPorLocal([pedido({ enPreDespacho: 10 }), pedido({ enPreDespacho: 6, enGuia: 4 }), pedido(salio("21"))]);
    expect([l.etapa, l.enEtapa, l.parcial]).toEqual(["pre_despacho", 2, true]);
    expect([l.enGuia, l.separadas, l.enPreDespacho]).toEqual([14, 30, 16]);
    expect([l.previsto, l.diasDemora, l.demorado]).toEqual(["2026-12-21", 2, true]);
  });
  it("si ya salieron todos, la demora del que salió más tarde y sin contar como demorado", () => {
    const [l] = agruparPorLocal([pedido(salio("21")), pedido(salio("22")), pedido({ estadoWms: "OD_TERMINADO" })]);
    expect([l.etapa, l.enEtapa, l.parcial, l.diasDemora, l.demorado]).toEqual(["despachado", 2, false, 1, false]);
    expect(agruparPorLocal([pedido({ estadoWms: "OD_TERMINADO" })])[0].diasDemora).toBeNull();
  });
  it("con dos grupos de cliente manda el primer vencimiento sin despachar", () => {
    const [l] = agruparPorLocal([pedido({ grupoCliente: "Viernes Propios 1" }), pedido({ grupoCliente: "Miercoles Propios" }), pedido(salio("21"))]);
    expect([l.previsto, l.diasDemora, l.grupos.length]).toEqual(["2026-12-23", 0, 3]);
  });
  it("ordena: más demora, después ingreso más viejo, después tienda", () => {
    const r = agruparPorLocal([
      pedido({ tienda: "3", grupoCliente: "Viernes Propios 1" }),
      pedido({ tienda: "20", grupoCliente: "Viernes Propios 1", ingresoEn: "2026-12-19T09:00:00-03:00" }),
      pedido({ tienda: "100", grupoCliente: "Viernes Propios 1", ingresoEn: "2026-12-19T09:00:00-03:00" }),
      pedido({ tienda: "4", grupoCliente: "Martes Propios" }),
      pedido({ tienda: "5" }),
    ]);
    expect(r.map((l) => l.tienda)).toEqual(["5", "4", "20", "100", "3"]);
  });
});
