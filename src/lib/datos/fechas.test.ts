import { describe, expect, it } from "vitest";

import { ordenarFechasDisponibles } from "@/lib/datos/fechas";

describe("ordenarFechasDisponibles", () => {
  it("distintas, asc y null al final", () => {
    expect(ordenarFechasDisponibles(["2026-12-08", null, "2026-12-01", "2026-12-08"])).toEqual([
      "2026-12-01",
      "2026-12-08",
      null,
    ]);
  });

  it("sin null no agrega null; vacío → vacío", () => {
    expect(ordenarFechasDisponibles(["2026-12-02", "2026-11-30"])).toEqual([
      "2026-11-30",
      "2026-12-02",
    ]);
    expect(ordenarFechasDisponibles([])).toEqual([]);
  });
});
