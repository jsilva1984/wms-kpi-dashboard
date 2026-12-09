import { describe, expect, it } from "vitest";

import {
  diaDeGrupoCliente,
  esContable,
  esEstadoContable,
  esGrupoContable,
  marcaDeSeller,
  metricas,
  resolverGrupoClienteUnico,
  resolverTiendaCliente,
  tipoPedido,
  tipoPedidoDeNombre,
} from "@/lib/reglas/noecom";

describe("filas contables (§5.1)", () => {
  it("excluye los 4 grupos sin importar mayúsculas ni espacios; vacío cuenta", () => {
    expect(esGrupoContable(" vidriera ")).toBe(false);
    expect(esGrupoContable("Materiales Empaque")).toBe(false);
    expect(esGrupoContable("PACKAGING")).toBe(false);
    expect(esGrupoContable("promocion")).toBe(false);
    expect(esGrupoContable("REMERAS")).toBe(true);
    expect(esGrupoContable(null)).toBe(true);
    expect(esGrupoContable("")).toBe(true);
  });

  it("OD_TERMINADO solo cuenta con incluirTerminados", () => {
    expect(esEstadoContable("od_terminado")).toBe(false);
    expect(esEstadoContable("OD_TERMINADO", true)).toBe(true);
    expect(esEstadoContable("OD_PENDIENTE")).toBe(true);
    expect(esEstadoContable(null)).toBe(true);
    expect(esContable({ grupo: "VIDRIERA", estado_pedido: "OD_PENDIENTE" })).toBe(false);
    expect(esContable({ grupo: "REMERAS", estado_pedido: "OD_PENDIENTE" })).toBe(true);
  });
});

describe("marcaDeSeller (§5.2)", () => {
  it("usa el valor exacto con trim y SIN SELLER si está vacío", () => {
    expect(marcaDeSeller("  Cheeky ")).toBe("Cheeky");
    expect(marcaDeSeller("")).toBe("SIN SELLER");
    expect(marcaDeSeller(null)).toBe("SIN SELLER");
  });
});

describe("tipo de pedido REMA/STD (§5.3)", () => {
  it('"SREMAC MARIA" no es REMA', () => {
    expect(tipoPedidoDeNombre("SREMAC MARIA JULIETA")).toBe("STD");
  });
  it('"PEDIDO REMA X" sí es REMA (palabra suelta, sin importar mayúsculas)', () => {
    expect(tipoPedidoDeNombre("PEDIDO REMA X")).toBe("REMA");
    expect(tipoPedidoDeNombre("03-12-rema-loc")).toBe("REMA");
    expect(tipoPedidoDeNombre(null)).toBe("STD");
  });
  it("un pedido en remaManual es REMA aunque el nombre no lo diga", () => {
    const manual = new Set(["P-1"]);
    expect(tipoPedido("P-1", "PEDIDO NORMAL", manual)).toBe("REMA");
    expect(tipoPedido("P-2", "PEDIDO NORMAL", manual)).toBe("STD");
  });
});

describe("metricas (§5.6)", () => {
  it("pendientes y eficiencias sobre totales; uni 0 → eficiencia 0", () => {
    expect(metricas({ uni: 100, pick: 40, sep: 25 })).toEqual({
      pendPick: 60,
      pendSep: 75,
      eficPick: 40,
      eficSep: 25,
    });
    expect(metricas({ uni: 0, pick: 0, sep: 0 })).toEqual({
      pendPick: 0,
      pendSep: 0,
      eficPick: 0,
      eficSep: 0,
    });
  });
});

describe("resolverTiendaCliente (§5.4)", () => {
  const clientes = new Map([["T2", { nombre: "Tienda Dos", canal: "FRANQUICIAS" }]]);

  it("un pedido con dos tiendas donde solo la segunda existe en clientes toma la segunda", () => {
    expect(resolverTiendaCliente(["T1", "T2"], clientes)).toEqual({
      codigoTienda: "T2",
      nombre: "Tienda Dos",
      canal: "FRANQUICIAS",
    });
  });
  it("ninguna existe → la primera con SIN CLIENTE / SIN CANAL", () => {
    expect(resolverTiendaCliente(["T9", "T8"], clientes)).toEqual({
      codigoTienda: "T9",
      nombre: "SIN CLIENTE",
      canal: "SIN CANAL",
    });
  });
  it("sin tiendas → SIN TIENDA / SIN CLIENTE / SIN CANAL", () => {
    expect(resolverTiendaCliente([], clientes)).toEqual({
      codigoTienda: "SIN TIENDA",
      nombre: "SIN CLIENTE",
      canal: "SIN CANAL",
    });
  });
});

describe("diaDeGrupoCliente (§5.5)", () => {
  it("reconoce días, acentos y franquicias", () => {
    expect(diaDeGrupoCliente("Lunes Propios")).toBe(1);
    expect(diaDeGrupoCliente("Miércoles Propios")).toBe(3);
    expect(diaDeGrupoCliente("Viernes Propios 1")).toBe(5);
    expect(diaDeGrupoCliente("Franquicias 1")).toBe(2);
    expect(diaDeGrupoCliente("Franquicias 4")).toBe(5);
    expect(diaDeGrupoCliente("Franquicias 5")).toBeNull();
    expect(diaDeGrupoCliente("Mayoristas")).toBeNull();
  });
});

describe("resolverGrupoClienteUnico (§5.5)", () => {
  const martesYFranq2 = ["Martes Propios", "Franquicias 2"];

  it("0 o 1 grupo: no hay nada que desambiguar", () => {
    expect(resolverGrupoClienteUnico("CUALQUIERA", [])).toBeNull();
    expect(resolverGrupoClienteUnico("03-12 REP MIE", ["Lunes Propios"])).toBe("Lunes Propios");
  });

  it('"03-12 REP MAR" en Martes Propios + Franquicias 2 → Martes Propios', () => {
    expect(resolverGrupoClienteUnico("03-12 REP MAR", martesYFranq2, "2026-12-03")).toBe(
      "Martes Propios",
    );
  });

  it('"03-12 REP MIE" en Martes Propios + Franquicias 2 → Franquicias 2', () => {
    expect(resolverGrupoClienteUnico("03-12 REP MIE", martesYFranq2, "2026-12-03")).toBe(
      "Franquicias 2",
    );
  });

  it('"MIÉ" con acento al final NO matchea el día (\\b de JS es ASCII, igual que el original)', () => {
    // Cae a fecha DD-MM (03/12/2026 = jueves, sin Propios de jueves) y luego a la fecha de
    // creación (jueves): Martes queda a 5 días y Franquicias 2 (miércoles) a 6 → Martes.
    expect(resolverGrupoClienteUnico("03-12 REP MIÉ", martesYFranq2, "2026-12-03")).toBe(
      "Martes Propios",
    );
  });

  it("sin día y con fecha DD-MM embebida → el grupo Propios de ese día", () => {
    // 09/12/2026 es miércoles; la fecha de creación (lunes) daría Martes por el último recurso.
    expect(
      resolverGrupoClienteUnico(
        "09-12 -1- CHK-PRO",
        ["Martes Propios", "Miercoles Propios"],
        "2026-12-07",
      ),
    ).toBe("Miercoles Propios");
  });

  it("fecha embebida en sábado no resuelve por nombre y cae a la fecha de creación", () => {
    // 12/12/2026 es sábado; creación miércoles 09/12 con Martes + Viernes → Viernes.
    expect(
      resolverGrupoClienteUnico(
        "12-12 CHK-PRO",
        ["Martes Propios", "Viernes Propios 1"],
        "2026-12-09",
      ),
    ).toBe("Viernes Propios 1");
  });

  it("fallback por fecha de creación: miércoles con Martes + Viernes → Viernes", () => {
    expect(
      resolverGrupoClienteUnico("PEDIDO X", ["Martes Propios", "Viernes Propios 1"], "2026-12-09"),
    ).toBe("Viernes Propios 1");
  });

  it("fallback por fecha de creación: sábado con Martes + Viernes → Martes", () => {
    expect(
      resolverGrupoClienteUnico("PEDIDO X", ["Martes Propios", "Viernes Propios 1"], "2026-12-12"),
    ).toBe("Martes Propios");
  });

  it("día del nombre que ningún grupo tiene → fallback por fecha de creación", () => {
    expect(
      resolverGrupoClienteUnico("JUE PRO", ["Martes Propios", "Viernes Propios 1"], "2026-12-09"),
    ).toBe("Viernes Propios 1");
  });

  it("empate por fecha de creación → null", () => {
    expect(
      resolverGrupoClienteUnico("PEDIDO X", ["Martes Propios", "Franquicias 1"], "2026-12-09"),
    ).toBeNull();
  });

  it("sin fecha y sin pistas en el nombre → null", () => {
    expect(resolverGrupoClienteUnico("PEDIDO X", ["Martes Propios", "Viernes Propios 1"], null)).toBeNull();
  });
});
