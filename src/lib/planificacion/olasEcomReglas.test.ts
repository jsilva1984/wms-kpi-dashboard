import { describe, expect, it } from "vitest";

import type { FiltroOlasEcom } from "@/schemas/planificacion/olasEcom";

import {
  ErrorFiltroOlas,
  aPedidoEcom,
  armarOlasAwada,
  armarOlasMulti,
  armarOlasSu,
  armarTandas,
  clasificarFilas,
  mismasOlas,
  nombreOla,
  parsearCreacion,
  proponerOlas,
  unidadesDe,
  type PedidoEcom,
} from "./olasEcomReglas";

const pad = (n: number) => String(n).padStart(2, "0");

/** Pedido creado `minuto` minutos después del 26/10/2026 00:00 (pasa de día si hace falta). */
function ped(paqueteId: number, unidades: number, minuto = paqueteId): PedidoEcom {
  const total = 26 * 1440 + minuto;
  const d = Math.floor(total / 1440);
  const creado = `${pad(d)}/10/2026 ${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}:00`;
  const c = parsearCreacion(creado);
  if (!c) throw new Error(`fecha de prueba inválida: ${creado}`);
  return { paqueteId, unidades, creado, dia: c.dia, ms: c.ms };
}
const ids = (r: { olas: { pedidos: { paqueteId: number }[] }[] }) => r.olas.map((o) => o.pedidos.map((p) => p.paqueteId));
const MULTI = { unidades: 40, incluirSu: false, incompleta: false };

/** PRNG determinista para que un fallo se pueda reproducir. */
const prng = (semilla: number) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("parsearCreacion", () => {
  it("lee fecha y hora", () => {
    expect(parsearCreacion("27/10/2026 10:45:13")).toEqual({ dia: "2026-10-27", ms: Date.UTC(2026, 9, 27, 10, 45, 13) });
    expect(parsearCreacion(" 27/10/2026 ")).toEqual({ dia: "2026-10-27", ms: Date.UTC(2026, 9, 27) });
  });

  it("fechas inexistentes o corruptas dan null", () => {
    for (const rota of ["31/02/2026 10:00:00", "27/10/2026 25:00:00", "27/10/2026 10:61:00", "2026-10-27", "", "hola", null, undefined, 5]) {
      expect(parsearCreacion(rota), `fecha: ${String(rota)}`).toBeNull();
    }
  });
});

describe("nombreOla", () => {
  it("Multi: courier, SD o FLEX y el día", () => {
    expect(nombreOla("intralog", false, "multi", "2026-10-28")).toBe("INTRA 28/10");
    expect(nombreOla("intralog", true, "multi", "2026-10-28")).toBe("INTRA SD 28/10");
    expect(nombreOla("meli", false, "multi", "2026-10-05")).toBe("MELI 05/10");
    expect(nombreOla("meli", true, "multi", "2026-10-05")).toBe("MELI FLEX 05/10");
  });

  it("SU lleva SU después del courier y antes de SD o FLEX", () => {
    expect(nombreOla("intralog", false, "su", "2026-10-28")).toBe("INTRA SU 28/10");
    expect(nombreOla("intralog", true, "su", "2026-10-28")).toBe("INTRA SU SD 28/10");
    expect(nombreOla("meli", true, "su", "2026-10-28")).toBe("MELI SU FLEX 28/10");
  });

  it("AWADA lleva AW delante", () => {
    expect(nombreOla("intralog", false, "awada", "2026-12-07")).toBe("AW INTRA 07/12");
    expect(nombreOla("intralog", true, "awada", "2026-12-07")).toBe("AW INTRA SD 07/12");
    expect(nombreOla("meli", false, "awada", "2026-12-07")).toBe("AW MELI 07/12");
    expect(nombreOla("meli", true, "awada", "2026-12-07")).toBe("AW MELI FLEX 07/12");
  });

  it("un día inválido falla en vez de armar un nombre roto", () => {
    expect(() => nombreOla("intralog", false, "multi", "28/10/2026")).toThrow(/Día inválido/);
  });
});

describe("aPedidoEcom y clasificarFilas", () => {
  const fila = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
    paquete_id: 1,
    canal: 1,
    tipo_orden: "ECOM",
    estado_pedido: "OD_PENDIENTE",
    razon_social: "CHEEKY",
    sector: "N2_ALMACEN",
    unidades: 3,
    mod_ecom: "SM",
    es_sameday: null,
    fecha_creacion_str: "26/10/2026 09:00:00",
    ...o,
  });
  const idsDe = (lista: PedidoEcom[]) => lista.map((p) => p.paqueteId);

  it("aPedidoEcom lee números en texto y descarta lo ilegible", () => {
    expect(aPedidoEcom(fila({ paquete_id: "123", unidades: "2" }))).toEqual({
      paqueteId: 123,
      unidades: 2,
      creado: "26/10/2026 09:00:00",
      dia: "2026-10-26",
      ms: Date.UTC(2026, 9, 26, 9),
    });
    expect(aPedidoEcom(fila({ unidades: 2.5 }))).toBeNull();
    expect(aPedidoEcom(fila({ unidades: "" }))).toBeNull();
    expect(aPedidoEcom(fila({ paquete_id: null }))).toBeNull();
    expect(aPedidoEcom(fila({ paquete_id: "" }))).toBeNull();
    expect(aPedidoEcom(fila({ fecha_creacion_str: "31/02/2026 10:00:00" }))).toBeNull();
  });

  it("separa Multi, SU y AWADA con los filtros del Panel", () => {
    const { porGrupo, descartados } = clasificarFilas(
      [
        fila({ paquete_id: 1 }),
        fila({ paquete_id: 2, unidades: 1 }),
        fila({ paquete_id: 3, razon_social: " awada ", sector: "N3_ALMACEN", unidades: 1 }),
        fila({ paquete_id: 4, razon_social: "AWADA", sector: "N3_ALMACEN", unidades: 7 }),
        // AWADA fuera de N3, otro seller en N3, otro canal, otro tipo, otro estado: no entran.
        fila({ paquete_id: 5, razon_social: "AWADA" }),
        fila({ paquete_id: 6, sector: "N3_ALMACEN" }),
        fila({ paquete_id: 7, canal: 5 }),
        fila({ paquete_id: 8, tipo_orden: "REP" }),
        fila({ paquete_id: 9, estado_pedido: "OD_PLANIFICADA" }),
        // mod_ecom SU con más de 1 unidad o unidades ilegibles: no son Multi ni SU (no cuentan como descartados).
        fila({ paquete_id: 10, mod_ecom: "SU" }),
        fila({ paquete_id: 11, unidades: "abc" }),
      ],
      "intralog",
    );
    expect(idsDe(porGrupo.normal.multi)).toEqual([1]);
    expect(idsDe(porGrupo.normal.su)).toEqual([2]);
    expect(idsDe(porGrupo.normal.awada)).toEqual([3, 4]);
    expect(porGrupo.sameday).toEqual({ multi: [], su: [], awada: [] });
    expect(descartados).toBe(0);
  });

  it("same day es es_sameday = 1 (número o texto); 0 y null son normales", () => {
    const { porGrupo } = clasificarFilas(
      [fila({ paquete_id: 1, es_sameday: 1 }), fila({ paquete_id: 2, es_sameday: "1" }), fila({ paquete_id: 3, es_sameday: 0 }), fila({ paquete_id: 4 })],
      "intralog",
    );
    expect(idsDe(porGrupo.sameday.multi)).toEqual([1, 2]);
    expect(idsDe(porGrupo.normal.multi)).toEqual([3, 4]);
  });

  it("el courier define el canal", () => {
    const filas = [fila({ paquete_id: 1, canal: 1 }), fila({ paquete_id: 2, canal: "5" })];
    expect(idsDe(clasificarFilas(filas, "intralog").porGrupo.normal.multi)).toEqual([1]);
    expect(idsDe(clasificarFilas(filas, "meli").porGrupo.normal.multi)).toEqual([2]);
  });

  it("un paquete repetido cuenta una vez, cuenta los ilegibles y ordena FIFO por fecha-hora y paquete", () => {
    const { porGrupo, descartados } = clasificarFilas(
      [
        fila({ paquete_id: 30, fecha_creacion_str: "26/10/2026 10:00:00" }),
        fila({ paquete_id: 20, fecha_creacion_str: "26/10/2026 08:00:00" }),
        fila({ paquete_id: 10, fecha_creacion_str: "26/10/2026 10:00:00" }),
        fila({ paquete_id: 20, fecha_creacion_str: "25/10/2026 08:00:00" }),
        fila({ paquete_id: 40, fecha_creacion_str: "ayer" }),
        fila({ paquete_id: 50, unidades: 2.5 }),
      ],
      "intralog",
    );
    expect(idsDe(porGrupo.normal.multi)).toEqual([20, 10, 30]);
    expect(porGrupo.normal.multi[0]?.creado).toBe("26/10/2026 08:00:00");
    expect(descartados).toBe(2);
  });
});

describe("armarTandas", () => {
  const u = (...unidades: number[]) => unidades.map((x) => ({ unidades: x }));
  const OPC = { maxPedidos: 10, maxUnidades: 40 };

  it("cierra de a 10 pedidos y deja el resto como incompleta", () => {
    const r = armarTandas(u(...(Array(11).fill(1) as number[])), OPC);
    expect(r.completas).toHaveLength(1);
    expect(r.completas[0]).toMatchObject({ motivo: "pedidos", unidades: 10 });
    expect(r.incompleta?.pedidos).toHaveLength(1);
  });

  it("el tope de unidades es estricto", () => {
    const r = armarTandas(u(30, 15, 5), OPC);
    expect(r.completas).toHaveLength(1);
    expect(r.completas[0]).toMatchObject({ motivo: "tope-unidades", unidades: 30 });
    expect(r.incompleta).toMatchObject({ unidades: 20 });
  });

  it("llegar justo al tope cierra la tanda", () => {
    const r = armarTandas(u(20, 20), OPC);
    expect(r.completas[0]).toMatchObject({ motivo: "unidades", unidades: 40 });
    expect(r.incompleta).toBeNull();
  });

  it("un pedido con el tope o más va solo sin cortar la tanda en curso", () => {
    const r = armarTandas(u(5, 45, 5), OPC);
    expect(r.completas.map((t) => t.unidades)).toEqual([45]);
    expect(r.incompleta).toMatchObject({ unidades: 10 });
  });

  it("las completas salen en el orden del primer pedido de cada una", () => {
    expect(armarTandas(u(5, 50, 35), OPC).completas.map((t) => t.motivo)).toEqual(["unidades", "pedido-grande"]);
  });

  it("una lista vacía no genera nada", () => {
    expect(armarTandas([], OPC)).toEqual({ completas: [], incompleta: null });
  });
});

describe("armarOlasMulti (FIFO)", () => {
  it("sin pedidos no hay olas ni sobrantes", () => {
    expect(armarOlasMulti([], [], MULTI)).toEqual({ olas: [], sobrantes: [] });
  });

  it("FIFO estricto por fecha y hora, no por id", () => {
    const r = armarOlasMulti([ped(1, 20, 18 * 60), ped(2, 20, 8 * 60), ped(3, 20, 9 * 60), ped(4, 20, 10 * 60)], [], MULTI);
    expect(ids(r)).toEqual([
      [2, 3],
      [4, 1],
    ]);
    expect(r.olas.map((o) => o.motivo)).toEqual(["unidades", "unidades"]);
  });

  it("procesa los días del más viejo al más nuevo aunque lleguen desordenados", () => {
    const r = armarOlasMulti([ped(3, 20, 1440 + 60), ped(1, 20, 60), ped(4, 20, 1440 + 120), ped(2, 20, 120)], [], MULTI);
    expect(r.olas.map((o) => [o.dia, o.pedidos.map((p) => p.paqueteId)])).toEqual([
      ["2026-10-26", [1, 2]],
      ["2026-10-27", [3, 4]],
    ]);
  });

  it("lo que no completa una ola pasa al día siguiente y la ola toma el día del pedido más viejo", () => {
    const r = armarOlasMulti([ped(1, 20, 540), ped(2, 20, 1440 + 540)], [], MULTI);
    expect(r.olas).toHaveLength(1);
    expect(r.olas[0]).toMatchObject({ dia: "2026-10-26", unidades: 40, pedidosSu: 0 });
    expect(ids(r)).toEqual([[1, 2]]);
    expect(r.sobrantes).toEqual([]);
  });

  it("cierra en 10 pedidos", () => {
    const r = armarOlasMulti(
      Array.from({ length: 12 }, (_, i) => ped(i + 1, 2)),
      [],
      MULTI,
    );
    expect(r.olas.map((o) => [o.pedidos.length, o.motivo])).toEqual([[10, "pedidos"]]);
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([11, 12]);
  });

  it("lo que queda sin completar es sobrante, salvo que se pida la incompleta", () => {
    const r = armarOlasMulti([ped(1, 20)], [], MULTI);
    expect(r.olas).toEqual([]);
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([1]);
    const con = armarOlasMulti([ped(1, 20)], [], { ...MULTI, incompleta: true });
    expect(con.olas.map((o) => o.motivo)).toEqual(["incompleta"]);
    expect(con.sobrantes).toEqual([]);
  });

  it("un pedido con el tope o más va solo; el tope es configurable", () => {
    expect(armarOlasMulti([ped(1, 45)], [], MULTI).olas[0]).toMatchObject({ motivo: "pedido-grande", unidades: 45 });
    const r = armarOlasMulti([ped(1, 6), ped(2, 6)], [], { ...MULTI, unidades: 10 });
    expect(r.olas.map((o) => o.motivo)).toEqual(["tope-unidades"]);
    expect(ids(r)).toEqual([[1]]);
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([2]);
  });

  describe("completar con pedidos SU", () => {
    const CON_SU = { ...MULTI, incluirSu: true };

    it("lo que sobra se completa con los SU más viejos y pasa a ser ola si llega al tope", () => {
      const r = armarOlasMulti([ped(1, 30, 540), ped(2, 8, 540)], [ped(902, 1, 660), ped(901, 1, 600), ped(903, 1, 720)], CON_SU);
      expect(r.olas).toHaveLength(1);
      expect(r.olas[0]).toMatchObject({ motivo: "relleno-su", unidades: 40, pedidosSu: 2 });
      expect(ids(r)).toEqual([[1, 2, 901, 902]]);
      expect(r.sobrantes).toEqual([]);
    });

    it("completa una ola ya armada hasta el tope de unidades", () => {
      const r = armarOlasMulti([ped(1, 19, 1), ped(2, 19, 2), ped(3, 19, 3)], [ped(901, 1, 600), ped(902, 1, 660)], CON_SU);
      // [1, 2] cierra por tope (38 + 19 > 40) y se completa con 2 SU; el 3 queda solo y no hay SU para completarlo.
      expect(ids(r)).toEqual([[1, 2, 901, 902]]);
      expect(r.olas[0]).toMatchObject({ motivo: "tope-unidades", unidades: 40, pedidosSu: 2 });
      expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([3]);
    });

    it("respeta el tope de 10 pedidos aunque falten unidades", () => {
      const nueve = Array.from({ length: 9 }, (_, i) => ped(i + 1, 2));
      const r = armarOlasMulti(nueve, [ped(901, 1, 600), ped(902, 1, 660)], CON_SU);
      expect(r.olas[0]?.pedidos).toHaveLength(10);
      expect(r.olas[0]).toMatchObject({ motivo: "relleno-su", pedidosSu: 1 });
      expect(ids(r)[0]?.at(-1)).toBe(901);
    });

    it("si los SU no alcanzan para completar lo que sobró, no se usan y queda como sobrante", () => {
      const r = armarOlasMulti([ped(1, 10)], [ped(901, 1, 600)], CON_SU);
      expect(r.olas).toEqual([]);
      expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([1]);
    });

    it("con la incompleta incluida, lo que sobró se arma igual con los SU que haya", () => {
      const r = armarOlasMulti([ped(1, 10)], [ped(901, 1, 600)], { ...CON_SU, incompleta: true });
      expect(r.olas.map((o) => [o.motivo, o.pedidosSu])).toEqual([["incompleta", 1]]);
      expect(ids(r)).toEqual([[1, 901]]);
    });

    it("los SU solos nunca arman una ola y sin incluirSu no se usan", () => {
      expect(armarOlasMulti([], [ped(901, 1), ped(902, 1)], { ...CON_SU, incompleta: true })).toEqual({ olas: [], sobrantes: [] });
      const pedidos = [ped(1, 30), ped(2, 8)];
      expect(armarOlasMulti(pedidos, [ped(901, 1, 600)], MULTI)).toEqual(armarOlasMulti(pedidos, [], MULTI));
    });

    it("un SU se usa en una sola ola", () => {
      const r = armarOlasMulti([ped(1, 39, 540), ped(2, 39, 540)], [ped(901, 1, 600)], CON_SU);
      expect(ids(r).flat().filter((id) => id >= 900)).toEqual([901]);
      expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([2]);
    });
  });

  describe("invariantes con datos al azar", () => {
    const generar = (semilla: number) => {
      const azar = prng(semilla);
      const multi = Array.from({ length: 300 }, (_, i) => ped(1000 + i, azar() < 0.02 ? 45 : 2 + Math.floor(azar() * 11), Math.floor(azar() * 4 * 1440)));
      const su = Array.from({ length: 80 }, (_, i) => ped(5000 + i, 1, Math.floor(azar() * 4 * 1440)));
      return { multi, su };
    };

    it("no pierde ni duplica pedidos y respeta los topes", () => {
      for (const semilla of [1, 2, 3, 42, 99]) {
        const { multi, su } = generar(semilla);
        const r = armarOlasMulti(multi, su, { unidades: 40, incluirSu: semilla % 2 === 0, incompleta: semilla === 3 });
        const vistos = [...ids(r).flat(), ...r.sobrantes.map((p) => p.paqueteId)];
        expect(new Set(vistos).size, `semilla ${semilla}`).toBe(vistos.length);
        expect(vistos.filter((id) => id < 5000).sort((a, b) => a - b)).toEqual(multi.map((p) => p.paqueteId));
        for (const o of r.olas) {
          expect(o.pedidos.length).toBeLessThanOrEqual(10);
          expect(o.unidades).toBe(o.pedidos.reduce((s, p) => s + p.unidades, 0));
          if (o.pedidos.length > 1) expect(o.unidades).toBeLessThanOrEqual(40);
          expect(o.pedidosSu).toBe(o.pedidos.filter((p) => p.paqueteId >= 5000).length);
        }
      }
    });

    it("el resultado no depende del orden en que llegan los pedidos", () => {
      const { multi, su } = generar(5);
      const opciones = { unidades: 40, incluirSu: true, incompleta: false };
      const a = armarOlasMulti(multi, su, opciones);
      const b = armarOlasMulti([...multi].reverse(), [...su].reverse(), opciones);
      expect(ids(b)).toEqual(ids(a));
      expect(b.sobrantes.map((p) => p.paqueteId)).toEqual(a.sobrantes.map((p) => p.paqueteId));
    });
  });
});

describe("armarOlasSu", () => {
  const muchos = (cantidad: number) => Array.from({ length: cantidad }, (_, i) => ped(i + 1, 1, i));

  it("arma olas completas con los pedidos más viejos primero y deja el resto como sobrante", () => {
    const r = armarOlasSu(muchos(2340), { unidades: 1000, incompleta: false });
    expect(r.olas.map((o) => [o.unidades, o.motivo])).toEqual([
      [1000, "unidades"],
      [1000, "unidades"],
    ]);
    expect(ids(r)[1]?.[0]).toBe(1001);
    expect(r.sobrantes).toHaveLength(340);
    expect(r.sobrantes[0]?.paqueteId).toBe(2001);
  });

  it("con la incompleta suma una última ola marcada como tal", () => {
    const r = armarOlasSu(muchos(2340), { unidades: 1000, incompleta: true });
    expect(r.olas.map((o) => [o.unidades, o.motivo])).toEqual([
      [1000, "unidades"],
      [1000, "unidades"],
      [340, "incompleta"],
    ]);
    expect(r.sobrantes).toEqual([]);
  });

  it("si justo se completan no hay incompleta aunque se pida", () => {
    const r = armarOlasSu(muchos(2000), { unidades: 1000, incompleta: true });
    expect(r.olas.map((o) => o.motivo)).toEqual(["unidades", "unidades"]);
  });

  it("FIFO estricto por fecha y hora y, a igualdad, por paquete", () => {
    expect(ids(armarOlasSu([ped(1, 1, 900), ped(2, 1, 500), ped(3, 1, 100), ped(4, 1, 700)], { unidades: 2, incompleta: false }))).toEqual([
      [3, 2],
      [4, 1],
    ]);
    expect(ids(armarOlasSu([ped(30, 1, 10), ped(10, 1, 10), ped(20, 1, 10)], { unidades: 3, incompleta: false }))).toEqual([[10, 20, 30]]);
  });

  it("una ola que cruza la medianoche lleva el día del pedido más viejo", () => {
    const [ola] = armarOlasSu([ped(1, 1, 1400), ped(2, 1, 1500)], { unidades: 2, incompleta: false }).olas;
    expect(ola?.dia).toBe("2026-10-26");
  });

  it("sin pedidos no hay nada", () => {
    expect(armarOlasSu([], { unidades: 1000, incompleta: true })).toEqual({ olas: [], sobrantes: [] });
  });
});

describe("armarOlasAwada", () => {
  const AW = { unidades: 25, incompleta: false };

  it("el ejemplo del doc: N=25 y pedidos de 10, 10, 10 y 3 → {10, 10} y sobra {10, 3}", () => {
    const pedidos = [ped(1, 10), ped(2, 10), ped(3, 10), ped(4, 3)];
    const r = armarOlasAwada(pedidos, AW);
    expect(ids(r)).toEqual([[1, 2]]);
    expect(r.olas[0]).toMatchObject({ unidades: 20, motivo: "tope-unidades" });
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([3, 4]);
    const con = armarOlasAwada(pedidos, { ...AW, incompleta: true });
    expect(con.olas.map((o) => [o.unidades, o.motivo])).toEqual([
      [20, "tope-unidades"],
      [13, "incompleta"],
    ]);
  });

  it("el caso real: 10 pedidos y 29 unidades dan 1 ola de 7 pedidos y 24 unidades", () => {
    const unidades = [1, 1, 1, 3, 4, 5, 9, 2, 2, 1];
    const r = armarOlasAwada(
      unidades.map((u, i) => ped(i + 1, u)),
      AW,
    );
    expect(ids(r)).toEqual([[1, 2, 3, 4, 5, 6, 7]]);
    expect(r.olas[0]?.unidades).toBe(24);
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([8, 9, 10]);
  });

  it("tope estricto: una ola nunca pasa de las unidades", () => {
    const r = armarOlasAwada([1, 2, 3, 4, 5].map((id) => ped(id, 10)), AW);
    expect(ids(r)).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(r.sobrantes.map((p) => p.paqueteId)).toEqual([5]);
  });

  it("un pedido que solo ya supera las unidades va solo, sin romper el orden", () => {
    const r = armarOlasAwada([ped(1, 5), ped(2, 30), ped(3, 5), ped(4, 20)], { ...AW, incompleta: true });
    expect(ids(r)).toEqual([[1], [2], [3, 4]]);
    expect(r.olas.map((o) => [o.unidades, o.motivo])).toEqual([
      [5, "tope-unidades"],
      [30, "pedido-grande"],
      [25, "unidades"],
    ]);
  });

  it("máximo 10 pedidos por ola aunque sean de 1 unidad", () => {
    const r = armarOlasAwada(
      Array.from({ length: 23 }, (_, i) => ped(i + 1, 1)),
      { unidades: 100, incompleta: false },
    );
    expect(r.olas.map((o) => o.pedidos.length)).toEqual([10, 10]);
    expect(r.sobrantes).toHaveLength(3);
  });

  it("una ola que junta dos días lleva el día del pedido más viejo", () => {
    expect(armarOlasAwada([ped(2, 3, 1440 + 5), ped(1, 3, 1430)], { ...AW, incompleta: true }).olas[0]?.dia).toBe("2026-10-26");
  });

  it("con 2.500 pedidos no pierde ni repite ninguno", () => {
    const pedidos = Array.from({ length: 2500 }, (_, i) => ped(i + 1, (i % 3) + 1, i));
    const r = armarOlasAwada(pedidos, { ...AW, incompleta: true });
    const todos = ids(r).flat();
    expect(todos).toHaveLength(2500);
    expect(new Set(todos).size).toBe(2500);
    expect(r.olas.every((o) => o.unidades <= 25 && o.pedidos.length <= 10)).toBe(true);
  });
});

describe("unidadesDe", () => {
  it("usa el defecto de cada tipo", () => {
    expect(unidadesDe({ tipo: "multi", unidades: undefined })).toBe(40);
    expect(unidadesDe({ tipo: "su", unidades: undefined })).toBe(1000);
    expect(unidadesDe({ tipo: "awada", unidades: undefined })).toBe(25);
  });

  it("acepta el rango y rechaza lo que se pasa", () => {
    expect(unidadesDe({ tipo: "multi", unidades: 100 })).toBe(100);
    expect(unidadesDe({ tipo: "su", unidades: 1000 })).toBe(1000);
    expect(() => unidadesDe({ tipo: "multi", unidades: 101 })).toThrow(ErrorFiltroOlas);
    expect(() => unidadesDe({ tipo: "su", unidades: 1001 })).toThrow(/van de 1 a 1000/);
    expect(() => unidadesDe({ tipo: "awada", unidades: 0 })).toThrow(ErrorFiltroOlas);
  });
});

describe("proponerOlas", () => {
  const fila = (paquete_id: number, minuto: number, o: Record<string, unknown> = {}): Record<string, unknown> => ({
    paquete_id,
    canal: 1,
    tipo_orden: "ECOM",
    estado_pedido: "OD_PENDIENTE",
    razon_social: "CHEEKY",
    sector: "N2_ALMACEN",
    unidades: 1,
    mod_ecom: "SU",
    es_sameday: null,
    fecha_creacion_str: ped(paquete_id, 1, minuto).creado,
    ...o,
  });
  const awada = (paquete_id: number, minuto: number, unidades: number) =>
    fila(paquete_id, minuto, { razon_social: "AWADA", sector: "N3_ALMACEN", unidades, mod_ecom: "SM" });
  const filtro = (o: Partial<FiltroOlasEcom>): FiltroOlasEcom => ({ courier: "intralog", sameday: false, tipo: "multi", incluirSu: false, incompleta: false, ...o });

  const { porGrupo } = clasificarFilas(
    [
      awada(1, 540, 10),
      awada(2, 541, 10),
      awada(3, 542, 10),
      awada(4, 543, 3),
      fila(10, 540, { unidades: 30, mod_ecom: "SM" }),
      fila(11, 540, { unidades: 8, mod_ecom: "SM" }),
      fila(20, 600),
      fila(21, 660),
      fila(22, 720),
      fila(30, 600, { es_sameday: 1 }),
    ],
    "intralog",
  );

  it("AWADA: nombre, día, desde/hasta sin segundos y sobrantes", () => {
    const p = proponerOlas(porGrupo, filtro({ tipo: "awada" }));
    expect(p.unidades).toBe(25);
    expect(p.olas).toEqual([
      {
        nombre: "AW INTRA 26/10",
        dia: "2026-10-26",
        motivo: "tope-unidades",
        pedidos: 2,
        unidades: 20,
        pedidosSu: 0,
        desde: "26/10/2026 09:00",
        hasta: "26/10/2026 09:01",
        paqueteIds: [1, 2],
      },
    ]);
    expect(p.sobrantes).toEqual({ pedidos: 2, unidades: 13 });
  });

  it("Multi con SU: cuenta los SU de relleno y el rango va del pedido más viejo al más nuevo", () => {
    const p = proponerOlas(porGrupo, filtro({ incluirSu: true }));
    expect(p.incluirSu).toBe(true);
    expect(p.olas).toHaveLength(1);
    expect(p.olas[0]).toMatchObject({
      nombre: "INTRA 26/10",
      motivo: "relleno-su",
      pedidos: 4,
      unidades: 40,
      pedidosSu: 2,
      desde: "26/10/2026 09:00",
      hasta: "26/10/2026 11:00",
      paqueteIds: [10, 11, 20, 21],
    });
    expect(proponerOlas(porGrupo, filtro({})).olas).toEqual([]);
  });

  it("SU: incluirSu no aplica, usa el grupo de la modalidad y el tope pedido", () => {
    const p = proponerOlas(porGrupo, filtro({ tipo: "su", unidades: 2, incluirSu: true }));
    expect(p.incluirSu).toBe(false);
    expect(p.olas.map((o) => [o.nombre, o.paqueteIds])).toEqual([["INTRA SU 26/10", [20, 21]]]);
    expect(p.sobrantes).toEqual({ pedidos: 1, unidades: 1 });
    const sd = proponerOlas(porGrupo, filtro({ tipo: "su", sameday: true, unidades: 1 }));
    expect(sd.olas.map((o) => [o.nombre, o.paqueteIds])).toEqual([["INTRA SU SD 26/10", [30]]]);
  });

  it("unidades fuera de rango → ErrorFiltroOlas", () => {
    expect(() => proponerOlas(porGrupo, filtro({ tipo: "awada", unidades: 500 }))).toThrow(ErrorFiltroOlas);
  });
});

describe("mismasOlas", () => {
  const propuesta = [
    { nombre: "INTRA 26/10", paqueteIds: [1, 2, 3] },
    { nombre: "INTRA 27/10", paqueteIds: [4, 5] },
  ];

  it("empareja por conjunto exacto de paquetes, en el orden pedido y con el nombre pedido", () => {
    expect(
      mismasOlas(
        [
          { nombre: " Mi ola ", paqueteIds: [5, 4] },
          { nombre: "Otra", paqueteIds: [3, 1, 2] },
        ],
        propuesta,
      ),
    ).toEqual({
      ok: true,
      olas: [
        { nombre: "Mi ola", paqueteIds: [4, 5] },
        { nombre: "Otra", paqueteIds: [1, 2, 3] },
      ],
    });
  });

  it("un subconjunto, un paquete de más o una ola repetida no coinciden", () => {
    expect(mismasOlas([{ nombre: "A", paqueteIds: [1, 2] }], propuesta)).toEqual({ ok: false, noCoinciden: ["A"] });
    expect(mismasOlas([{ nombre: "B", paqueteIds: [4, 5, 6] }], propuesta)).toEqual({ ok: false, noCoinciden: ["B"] });
    expect(
      mismasOlas(
        [
          { nombre: "C", paqueteIds: [4, 5] },
          { nombre: "D", paqueteIds: [5, 4] },
        ],
        propuesta,
      ),
    ).toEqual({ ok: false, noCoinciden: ["D"] });
  });
});
