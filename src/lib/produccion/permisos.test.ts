import { describe, expect, it } from "vitest";

import { partirRango, sumarDias } from "@/lib/produccion/calcular";
import { DIAS_MAX_ACTUALIZAR, permisosProduccion, rangoDeActualizar } from "@/lib/produccion/permisos";
import { DIAS_MAX_POR_IMPORTACION } from "@/schemas/produccion/produccion";

const HOY = "2026-12-10";

describe("rangoDeActualizar", () => {
  it("la ventana es de 30 días incluido hoy", () => {
    expect(DIAS_MAX_ACTUALIZAR).toBe(30);
  });

  it("acepta rangos que terminan hoy", () => {
    expect(rangoDeActualizar({ desde: "2026-12-04", hasta: HOY }, HOY)).toBe(true);
    expect(rangoDeActualizar({ desde: HOY, hasta: HOY }, HOY)).toBe(true);
  });

  it("acepta exactamente 30 días hacia atrás (hoy − 29)", () => {
    expect(rangoDeActualizar({ desde: "2026-11-11", hasta: "2026-11-17" }, HOY)).toBe(true);
  });

  it("rechaza si empieza antes de hoy − 29", () => {
    expect(rangoDeActualizar({ desde: "2026-11-10", hasta: "2026-11-16" }, HOY)).toBe(false);
  });

  it("rechaza si termina después de hoy", () => {
    expect(rangoDeActualizar({ desde: "2026-12-08", hasta: "2026-12-11" }, HOY)).toBe(false);
  });

  it("rechaza rangos invertidos", () => {
    expect(rangoDeActualizar({ desde: HOY, hasta: "2026-12-09" }, HOY)).toBe(false);
  });

  it("todos los tramos de 7/14/30 días los acepta", () => {
    for (const dias of [7, 14, 30]) {
      const tramos = partirRango(sumarDias(HOY, -(dias - 1)), HOY, DIAS_MAX_POR_IMPORTACION);
      for (const t of tramos) expect(rangoDeActualizar(t, HOY)).toBe(true);
    }
  });

  it("cruza años", () => {
    expect(rangoDeActualizar({ desde: "2026-12-05", hasta: "2026-12-11" }, "2027-01-03")).toBe(true);
    expect(rangoDeActualizar({ desde: "2026-12-04", hasta: "2026-12-10" }, "2027-01-03")).toBe(false);
  });
});

describe("permisosProduccion", () => {
  it("sin body: solo actualizar", () => {
    expect(permisosProduccion(null, HOY)).toEqual(["produccion.actualizar"]);
  });

  it("rango dentro de los últimos 30 días: actualizar o importar", () => {
    expect(permisosProduccion({ desde: "2026-12-04", hasta: HOY }, HOY)).toEqual([
      "produccion.actualizar",
      "produccion.importar",
    ]);
  });

  it("rango histórico: solo importar", () => {
    expect(permisosProduccion({ desde: "2026-10-01", hasta: "2026-10-07" }, HOY)).toEqual([
      "produccion.importar",
    ]);
  });
});
