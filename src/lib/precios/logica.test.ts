import { describe, expect, it } from "vitest";

import {
  agruparLecturas,
  disponiblesDeStock,
  formTransferirSku,
  paDeRespuesta,
  paginaDePallets,
  ptsDelSku,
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

describe("ptsDelSku", () => {
  // Formas reales de pallet/find_by_paginated?sku=&tipo=PT (22/12/2026), recortadas.
  const pagina = {
    content: [
      { palletId: 37522, numero: "PT37522", fecha: "2023-09-25T13:20:13.000+00:00", tipo: "PT", es_ingreso: null, estadoValor: null, ubicacionCodigo: "A1" },
      { palletId: 1192332, numero: "90000000338080", fecha: "2026-02-20T17:26:24.000+00:00", tipo: "PT", es_ingreso: null },
      { palletId: 1616151, numero: "PT1616151", fecha: "2026-12-18T17:55:18.000+00:00", tipo: "PT", es_ingreso: true, estadoValor: "PA_CONTEO_CERRADO", ubicacionCodigo: "SP" },
      { palletId: 1500000, numero: "pt1500000", fecha: "2026-12-18T17:55:18.000+00:00", tipo: "PT", es_ingreso: false },
      { palletId: 1616151, numero: "PT1616151", fecha: "2026-12-18T17:55:18.000+00:00", tipo: "PT" },
      { palletId: 999, numero: "PT999", fecha: null, tipo: "PT" },
    ],
    totalElements: 6,
  };
  it("cualquier PT (con o sin marca de ingreso), de la más nueva a la más vieja, sin repetidas", () => {
    const { filas, total } = paginaDePallets(pagina);
    expect(total).toBe(6);
    expect(ptsDelSku(filas).map((p) => p.numero)).toEqual(["PT1616151", "PT1500000", "PT37522", "PT999"]);
    expect(ptsDelSku(filas)[0]).toEqual({
      palletId: 1616151,
      numero: "PT1616151",
      estado: "PA_CONTEO_CERRADO",
      ubicacion: "SP",
      fecha: "2026-12-18T17:55:18.000+00:00",
    });
  });
  it("sin totalElements usa el largo de la página", () => {
    expect(paginaDePallets({ content: [{}, {}] }).total).toBe(2);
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
