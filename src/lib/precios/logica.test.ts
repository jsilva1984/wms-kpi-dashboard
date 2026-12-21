import { describe, expect, it } from "vitest";

import {
  agruparLecturas,
  disponiblesDeStock,
  formTransferirSku,
  paDeRespuesta,
  ptsDeIngreso,
  resultadoDeTransferencia,
} from "@/lib/precios/logica";
import { TransferirPreciosBodySchema, ValidarPreciosBodySchema } from "@/schemas/precios/precios";

describe("agruparLecturas", () => {
  it("suma los repetidos, normaliza y respeta el orden de la primera lectura", () => {
    expect(agruparLecturas("I2700141%40U\n i2700141%40u \r\nI2700151%40U\n\n\tI2700141%40U;CHK1")).toEqual([
      { sku: "I2700141%40U", cantidad: 3 },
      { sku: "I2700151%40U", cantidad: 1 },
      { sku: "CHK1", cantidad: 1 },
    ]);
    expect(agruparLecturas("  \n \n")).toEqual([]);
  });
});

describe("ptsDeIngreso", () => {
  // Forma real de pallet/find_by_paginated?sku=I2700141%2540U (21/12/2026), recortada.
  const pagina = {
    content: [
      { palletId: 1598227, numero: "PA1598227", tipo: "PA", es_ingreso: null, estadoValor: null, ubicacionCodigo: "SP2", unidades: 60 },
      { palletId: 1616151, numero: "PT1616151", tipo: "PT", es_ingreso: true, estadoValor: "PA_CONTEO_CERRADO", ubicacionCodigo: "SP", unidades: 7400 },
      { palletId: 323901, numero: "DE323901", tipo: "PT", es_ingreso: true, estadoValor: null, ubicacionCodigo: "SU" },
      { palletId: 70153, numero: "PT70153", tipo: "PT", es_ingreso: null, estadoValor: null, ubicacionCodigo: null },
    ],
    totalElements: 4,
  };
  it("solo PT con la marca de ingreso (y número que empieza con PT)", () => {
    expect(ptsDeIngreso(pagina)).toEqual([
      { palletId: 1616151, numero: "PT1616151", estado: "PA_CONTEO_CERRADO", ubicacion: "SP" },
    ]);
  });
});

describe("disponiblesDeStock", () => {
  const stock = [
    { pallet_contenidoId: null, sku: "I2700141%40U", unidades: 1198, unidades_planificadas: 0, total_unidades: 1198 },
    { pallet_contenidoId: null, sku: "I2700151%40U", unidades: 1598, unidades_planificadas: 100, total_unidades: 1698 },
  ];
  it("unidades del SKU menos las planificadas", () => {
    expect(disponiblesDeStock(stock, "i2700141%40u")).toBe(1198);
    expect(disponiblesDeStock(stock, "I2700151%40U")).toBe(1498);
    expect(disponiblesDeStock(stock, "OTRO")).toBe(0);
  });
});

describe("paDeRespuesta", () => {
  it("lee la PA y marca si es tipo PA", () => {
    const pa = { palletId: 1598227, numero: "PA1598227", tipo: "PA", clienteNombre: "DEPOSITO PRECIOS - CHEEK S.A.", ubicacionCodigo: "SP2", estadoValor: null };
    const pagina = (...filas: object[]) => ({ content: filas, totalElements: filas.length });
    expect(paDeRespuesta(pagina({ ...pa, numero: "PA15982270" }, pa), "pa1598227")).toEqual({
      palletId: 1598227,
      numero: "PA1598227",
      tipo: "PA",
      esPa: true,
      cliente: "DEPOSITO PRECIOS - CHEEK S.A.",
      ubicacion: "SP2",
      estado: null,
    });
    expect(paDeRespuesta(pagina({ ...pa, numero: "PT1616151", tipo: "PT" }), "PT1616151")?.esPa).toBe(false);
    expect(paDeRespuesta(pagina(), "PA1")).toBeNull();
    expect(paDeRespuesta(null, "PA1")).toBeNull();
    expect(paDeRespuesta(pagina(pa), "PA9999")).toBeNull();
  });
});

describe("resultadoDeTransferencia", () => {
  it("igual que la handheld", () => {
    expect(resultadoDeTransferencia({ resultado: "EXITO", mensajes: [] })).toEqual({ ok: true, mensaje: null });
    expect(resultadoDeTransferencia({ mensajes: [] })).toEqual({ ok: true, mensaje: null });
    expect(resultadoDeTransferencia({ resultado: "EXITO", mensajes: ["Quedan 3"] })).toEqual({ ok: true, mensaje: "Quedan 3" });
    expect(resultadoDeTransferencia({ resultado: "ERROR", mensajes: ["Stock insuficiente"] })).toEqual({
      ok: false,
      mensaje: "Stock insuficiente",
    });
    expect(resultadoDeTransferencia({ resultado: "ERROR", mensajes: [] }).ok).toBe(false);
    expect(resultadoDeTransferencia({}).ok).toBe(false);
    expect(resultadoDeTransferencia("x").ok).toBe(false);
  });
});

describe("formTransferirSku", () => {
  it("arma el form de la opción 6", () => {
    expect(formTransferirSku({ pt: "PT1616151", sku: "i2700141%40u", cantidad: 3 }, "PA1598227").toString()).toBe(
      "pallet=PT1616151&sku=I2700141%2540U&cantidades=3&palletDestino=PA1598227",
    );
  });
});

describe("schemas", () => {
  it("normaliza y rechaza repetidos o contenedores inválidos", () => {
    expect(ValidarPreciosBodySchema.parse({ items: [{ sku: " i27%40u ", cantidad: 2 }] }).items[0]?.sku).toBe("I27%40U");
    expect(ValidarPreciosBodySchema.safeParse({ items: [{ sku: "A", cantidad: 1 }, { sku: "a", cantidad: 1 }] }).success).toBe(false);
    expect(ValidarPreciosBodySchema.safeParse({ items: [{ sku: "A", cantidad: 0 }] }).success).toBe(false);
    expect(TransferirPreciosBodySchema.parse({ pa: "pa1598227", items: [{ sku: "a", pt: "pt1", cantidad: 1 }] }).pa).toBe("PA1598227");
    expect(TransferirPreciosBodySchema.safeParse({ pa: "PA 1", items: [{ sku: "a", pt: "PT1", cantidad: 1 }] }).success).toBe(false);
  });
});
