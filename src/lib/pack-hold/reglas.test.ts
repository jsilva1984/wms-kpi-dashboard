import { describe, expect, it } from "vitest";

import { GuiasCabWmsSchema } from "@/lib/expedicion/guias";

import {
  armarTramos,
  contenedoresDe,
  DetalleGuiaWmsSchema,
  diasHabiles,
  filasPackHold,
  inicioVentana,
  parsearPackingCantidades,
} from "./reglas";

describe("inicioVentana", () => {
  const hoy = "2026-12-30";

  it("60 días sin pendientes o con pendientes más nuevas", () => {
    expect(inicioVentana(hoy, null)).toBe("2026-10-31");
    expect(inicioVentana(hoy, "2026-12-01T12:00:00Z")).toBe("2026-10-31");
  });

  it("llega hasta la pendiente más vieja, en día de Argentina", () => {
    expect(inicioVentana(hoy, "2026-09-10T02:00:00Z")).toBe("2026-09-09");
  });

  it("no pasa de 365 días", () => {
    expect(inicioVentana(hoy, "2024-01-01T12:00:00Z")).toBe("2025-12-30");
  });
});

describe("armarTramos", () => {
  it("cubre todo el rango y cada tramo repite el último día del anterior", () => {
    const tramos = armarTramos("2026-10-31", "2026-12-31");
    expect(tramos).toEqual([
      { desde: "2026-10-31", hasta: "2026-11-29" },
      { desde: "2026-11-29", hasta: "2026-12-28" },
      { desde: "2026-12-28", hasta: "2026-12-31" },
    ]);
  });

  it("un solo tramo si el rango es corto o justo", () => {
    expect(armarTramos("2026-12-01", "2026-12-05")).toEqual([{ desde: "2026-12-01", hasta: "2026-12-05" }]);
    expect(armarTramos("2026-12-01", "2026-12-30")).toEqual([{ desde: "2026-12-01", hasta: "2026-12-30" }]);
  });
});

describe("filasPackHold", () => {
  const cruda = {
    despacho_cab_id: 10,
    guia: 5001,
    tipo: "FRANQUICIA",
    cliente_nombre: "2233 LOCAL DE PRUEBA",
    transporte_nombre: "TRANSPORTE X",
    estado_nombre: "DP_INICIADO",
    cajas: 3,
    unidades: 40,
    fecha_creacion: "2026-12-16T14:00:00.000+00:00",
  };

  it("deja solo franquicias en DP_INICIADO, sin importar espacios ni mayúsculas", () => {
    const filas = filasPackHold(
      GuiasCabWmsSchema.parse([
        cruda,
        { ...cruda, despacho_cab_id: 11, tipo: " franquicia ", estado_nombre: "dp_iniciado " },
        { ...cruda, despacho_cab_id: 12, tipo: "PROPIO" },
        { ...cruda, despacho_cab_id: 13, estado_nombre: "DP_DESPACHADO" },
        { ...cruda, despacho_cab_id: 14, tipo: null },
      ]),
    );
    expect(filas.map((f) => f.cab_id)).toEqual([10, 11]);
    expect(filas[0]).toEqual({
      cab_id: 10,
      numero: 5001,
      cliente: "2233 LOCAL DE PRUEBA",
      cliente_codigo: "2233",
      creada_en: "2026-12-16T14:00:00.000+00:00",
      cajas: 3,
      unidades: 40,
    });
  });

  it("no repite las guías del día solapado", () => {
    expect(filasPackHold(GuiasCabWmsSchema.parse([cruda, cruda]))).toHaveLength(1);
  });
});

describe("diasHabiles", () => {
  const feriados = new Set(["2026-12-25"]);

  it("creada hoy = 0; cuenta desde el día siguiente", () => {
    expect(diasHabiles("2026-12-30T15:00:00Z", "2026-12-30", feriados)).toBe(0);
    expect(diasHabiles("2026-12-29T15:00:00Z", "2026-12-30", feriados)).toBe(1);
  });

  it("saltea fines de semana y feriados", () => {
    // Jueves 24 → lunes 28: viernes feriado y fin de semana.
    expect(diasHabiles("2026-12-24T15:00:00Z", "2026-12-28", feriados)).toBe(1);
  });

  it("usa el día de Argentina de la creación", () => {
    // 01:00 UTC del 30 = 22:00 del 29.
    expect(diasHabiles("2026-12-30T01:00:00Z", "2026-12-30", feriados)).toBe(1);
  });
});

describe("contenedoresDe", () => {
  it("normaliza, suma repetidos y saltea los que no tienen caja", () => {
    const detalle = DetalleGuiaWmsSchema.parse([
      { caja: " dp 001 ", cantidad: 5, remito: null, otro: "x" },
      { caja: "DP001", cantidad: "3", remito: 77 },
      { caja: null, cantidad: 9, remito: "R" },
      { caja: "DP002", cantidad: null, remito: "R2" },
    ]);
    expect(contenedoresDe(detalle)).toEqual([
      { contenedor: "DP001", unidades: 8, remito: "77" },
      { contenedor: "DP002", unidades: 0, remito: "R2" },
    ]);
  });

  it("sin el campo cantidad es una respuesta fuera de formato", () => {
    expect(DetalleGuiaWmsSchema.safeParse([{ caja: "DP001", remito: null }]).success).toBe(false);
  });
});

describe("parsearPackingCantidades", () => {
  const encabezado = "Guia; Cliente cc; Caja; Remito; Sku; Descripcion; Cant; SkuCant";

  it("usa la columna Cant y suma caja + SKU repetidos", () => {
    const csv = [
      `\uFEFF${encabezado}`,
      "1; 2233; dp001 ; R1; SKU1 ; Remera; 2; 9",
      "1; 2233; DP001; R1; SKU1; Remera; 3; 9",
      "1; 2233; DP001; R1; SKU2; Buzo; 1; 1",
      "1; 2233; DP002; R1; SKU1; Remera; 4; 9",
      "",
      "1; 2233; ; R1; SKU1; Remera; 4; 9",
    ].join("\r\n");
    expect([...(parsearPackingCantidades(csv) ?? [])]).toEqual([
      ["DP001", [{ sku: "SKU1", cantidad: 5 }, { sku: "SKU2", cantidad: 1 }]],
      ["DP002", [{ sku: "SKU1", cantidad: 4 }]],
    ]);
  });

  it("vacío sin datos; null si una cantidad es ilegible", () => {
    expect(parsearPackingCantidades(encabezado)?.size).toBe(0);
    expect(parsearPackingCantidades("1; 2233; DP001; R1; SKU1; Remera; dos; 2")).toBeNull();
    expect(parsearPackingCantidades("1; 2233; DP001; R1; SKU1")).toBeNull();
  });
});
