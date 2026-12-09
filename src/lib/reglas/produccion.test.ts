import { describe, expect, it } from "vitest";

import { ORDEN_PROCESOS, mapearTipoProceso, rangoProceso } from "@/lib/reglas/produccion";

describe("mapearTipoProceso", () => {
  it("DEVOLUCIONES y SEPARACION → REMANENTES", () => {
    expect(mapearTipoProceso("DEVOLUCIONES")).toBe("REMANENTES");
    expect(mapearTipoProceso(" separacion ")).toBe("REMANENTES");
  });
  it("INGRESO → null (se descarta)", () => {
    expect(mapearTipoProceso("INGRESO")).toBeNull();
    expect(mapearTipoProceso(" ingreso")).toBeNull();
  });
  it("el resto queda en mayúsculas tal cual", () => {
    expect(mapearTipoProceso("picking ecom")).toBe("PICKING ECOM");
    expect(mapearTipoProceso("CONTEO CICLICO")).toBe("CONTEO CICLICO");
  });
});

describe("rangoProceso", () => {
  it("sigue ORDEN_PROCESOS y manda los no listados al final", () => {
    expect(rangoProceso("CARGA INICIAL")).toBe(0);
    expect(rangoProceso("FINISHING REPO")).toBe(ORDEN_PROCESOS.length - 1);
    expect(rangoProceso("CONTEO CICLICO")).toBe(100);
  });
});
