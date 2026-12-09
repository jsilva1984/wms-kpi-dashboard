import { describe, expect, it } from "vitest";

import { derivarGrupoTienda, derivarPedidos, type Maestros } from "@/lib/reglas/derivados";
import { DerivadosGrupoTiendaSchema, DerivadosPedidoSchema } from "@/schemas/ingesta/ingesta";

function maestros(parcial: Partial<Maestros> = {}): Maestros {
  return {
    clientes: new Map([
      ["T2", { nombre: "Tienda Dos", canal: "FRANQUICIAS" }],
      ["T3", { nombre: "Tienda Tres", canal: "PROPIOS" }],
      ["T4", { nombre: "Tienda Cuatro", canal: "PROPIOS" }],
    ]),
    gruposPorCodigo: new Map([
      ["T2", ["Martes Propios", "Franquicias 2"]],
      ["T3", ["Martes Propios", "Viernes Propios 1"]],
      ["T4", ["Jueves Propios"]],
    ]),
    remaManual: new Set(["P-MANUAL"]),
    asignaciones: new Map<string, string>(),
    ...parcial,
  };
}

const linea = (pedido: string, nombre: string | null, fecha: string | null = "2026-12-09") => ({
  pedido,
  nombre_pedido: nombre,
  fecha_creacion: fecha,
});

describe("derivarPedidos", () => {
  it("tipo de pedido: SREMAC no es REMA, REMA suelto sí, remaManual sí", () => {
    const r = derivarPedidos(
      [
        linea("P-1", "SREMAC MARIA"),
        linea("P-2", "PEDIDO REMA X"),
        linea("P-MANUAL", "PEDIDO NORMAL"),
      ],
      [],
      maestros(),
    );
    expect(r.get("P-1")?.tipo_pedido).toBe("STD");
    expect(r.get("P-2")?.tipo_pedido).toBe("REMA");
    expect(r.get("P-MANUAL")?.tipo_pedido).toBe("REMA");
  });

  it("con dos tiendas donde solo la segunda existe en clientes toma la segunda", () => {
    const r = derivarPedidos(
      [linea("P-1", "03-12 REP MAR")],
      [
        { pedido: "P-1", tiendas_destino: "T1" },
        { pedido: "P-1", tiendas_destino: "T2" },
      ],
      maestros(),
    );
    expect(r.get("P-1")).toEqual({
      tipo_pedido: "STD",
      codigo_tienda: "T2",
      cliente: "Tienda Dos",
      canal: "FRANQUICIAS",
      grupo_cliente: "Martes Propios",
    });
  });

  it('sin tiendas → "SIN TIENDA" / "SIN CLIENTE" / "SIN CANAL" y grupo null', () => {
    const r = derivarPedidos([linea("P-1", "PEDIDO X")], [], maestros());
    expect(r.get("P-1")).toEqual({
      tipo_pedido: "STD",
      codigo_tienda: "SIN TIENDA",
      cliente: "SIN CLIENTE",
      canal: "SIN CANAL",
      grupo_cliente: null,
    });
  });

  it('tienda en Martes Propios + Franquicias 2: "03-12 REP MAR" → Martes, "MIE" → Franquicias 2', () => {
    const tiendas = [
      { pedido: "P-MAR", tiendas_destino: "T2" },
      { pedido: "P-MIE", tiendas_destino: "T2" },
    ];
    const r = derivarPedidos(
      [linea("P-MAR", "03-12 REP MAR"), linea("P-MIE", "03-12 REP MIE")],
      tiendas,
      maestros(),
    );
    expect(r.get("P-MAR")?.grupo_cliente).toBe("Martes Propios");
    expect(r.get("P-MIE")?.grupo_cliente).toBe("Franquicias 2");
  });

  it("sin día: fecha DD-MM embebida y fallback por fecha de creación", () => {
    const m = maestros({
      gruposPorCodigo: new Map([["T3", ["Martes Propios", "Viernes Propios 1", "Miercoles Propios"]]]),
    });
    const tiendas = [
      { pedido: "P-EMB", tiendas_destino: "T3" },
      { pedido: "P-MIE", tiendas_destino: "T3" },
    ];
    // 09/12/2026 = miércoles → Miercoles Propios aunque se haya creado el lunes.
    const r = derivarPedidos(
      [linea("P-EMB", "09-12 -1- CHK-PRO", "2026-12-07"), linea("P-MIE", "PEDIDO X", "2026-12-09")],
      tiendas,
      m,
    );
    expect(r.get("P-EMB")?.grupo_cliente).toBe("Miercoles Propios");
    // Creado el miércoles: el grupo cuyo día llega primero es el de miércoles (distancia 0).
    expect(r.get("P-MIE")?.grupo_cliente).toBe("Miercoles Propios");
  });

  it("fallback por fecha de creación: miércoles con Martes + Viernes → Viernes; sábado → Martes", () => {
    const tiendas = [
      { pedido: "P-MIE", tiendas_destino: "T3" },
      { pedido: "P-SAB", tiendas_destino: "T3" },
    ];
    const r = derivarPedidos(
      [linea("P-MIE", "PEDIDO X", "2026-12-09"), linea("P-SAB", "PEDIDO X", "2026-12-12")],
      tiendas,
      maestros(),
    );
    expect(r.get("P-MIE")?.grupo_cliente).toBe("Viernes Propios 1");
    expect(r.get("P-SAB")?.grupo_cliente).toBe("Martes Propios");
  });

  it("empate por fecha de creación → null", () => {
    const m = maestros({ gruposPorCodigo: new Map([["T2", ["Martes Propios", "Franquicias 1"]]]) });
    const r = derivarPedidos(
      [linea("P-1", "PEDIDO X", "2026-12-09")],
      [{ pedido: "P-1", tiendas_destino: "T2" }],
      m,
    );
    expect(r.get("P-1")?.grupo_cliente).toBeNull();
  });

  it("la asignación manual gana sobre la resolución por tienda", () => {
    const m = maestros({ asignaciones: new Map([["P-1", "Lunes Propios"]]) });
    const r = derivarPedidos(
      [linea("P-1", "03-12 REP MAR")],
      [{ pedido: "P-1", tiendas_destino: "T2" }],
      m,
    );
    expect(r.get("P-1")?.grupo_cliente).toBe("Lunes Propios");
  });

  it("nombre y fecha salen de la primera línea; todo cumple el contrato", () => {
    const r = derivarPedidos(
      [linea("P-1", "PEDIDO REMA"), linea("P-1", "OTRO NOMBRE")],
      [],
      maestros(),
    );
    expect(r.size).toBe(1);
    expect(r.get("P-1")?.tipo_pedido).toBe("REMA");
    for (const d of r.values()) expect(DerivadosPedidoSchema.safeParse(d).success).toBe(true);
  });
});

describe("derivarGrupoTienda", () => {
  it("un pedido con tiendas en dos grupos da dos grupos distintos (resolución por tienda)", () => {
    const filas = [
      { ...linea("P-1", "PEDIDO X"), tienda: "T4" },
      { ...linea("P-1", "PEDIDO X"), tienda: "T3" },
      { ...linea("P-1", "PEDIDO X"), tienda: "T3" },
    ];
    const r = derivarGrupoTienda(filas, maestros());
    expect(r).toHaveLength(3);
    expect(r[0]).toEqual({
      tipo_pedido: "STD",
      cliente: "Tienda Cuatro",
      canal: "PROPIOS",
      grupo_cliente: "Jueves Propios",
      tiendas_pedido: 2,
    });
    // T3 (Martes + Viernes) creado el miércoles → Viernes.
    expect(r[1].grupo_cliente).toBe("Viernes Propios 1");
    expect(new Set(r.map((d) => d.grupo_cliente)).size).toBe(2);
    for (const d of r) expect(DerivadosGrupoTiendaSchema.safeParse(d).success).toBe(true);
  });

  it("tienda vacía o desconocida → SIN CLIENTE / SIN CANAL; no cuenta en tiendas_pedido", () => {
    const r = derivarGrupoTienda(
      [
        { ...linea("P-1", "PEDIDO X"), tienda: null },
        { ...linea("P-1", "PEDIDO X"), tienda: "T9" },
      ],
      maestros(),
    );
    expect(r[0]).toMatchObject({ cliente: "SIN CLIENTE", canal: "SIN CANAL", grupo_cliente: null, tiendas_pedido: 1 });
    expect(r[1]).toMatchObject({ cliente: "SIN CLIENTE", canal: "SIN CANAL", tiendas_pedido: 1 });
  });

  it("la asignación manual gana también por tienda", () => {
    const m = maestros({ asignaciones: new Map([["P-1", "Lunes Propios"]]) });
    const r = derivarGrupoTienda(
      [
        { ...linea("P-1", "PEDIDO X"), tienda: "T4" },
        { ...linea("P-1", "PEDIDO X"), tienda: "T3" },
      ],
      m,
    );
    expect(r.map((d) => d.grupo_cliente)).toEqual(["Lunes Propios", "Lunes Propios"]);
  });
});
