import { describe, expect, it } from "vitest";

import { cambiosDePlantilla, claveCelda, mapearPlantilla } from "@/lib/admin/plantillas";
import type { Permiso } from "@/schemas/auth/permisos";

const base = {
  permisos: ["expedicion.interlocales", "expedicion.hoja_ruta"] as Permiso[],
  marcaIds: ["a"],
  visibles: ["a", "b"],
  actuales: new Set([claveCelda("a", "expedicion.interlocales"), claveCelda("a", "ciclo.ver"), claveCelda("b", "ciclo.ver"), claveCelda("inactiva", "ciclo.ver")]),
  quitarResto: false,
};
const resumen = (x: Parameters<typeof cambiosDePlantilla>[0]) =>
  [...cambiosDePlantilla(x).values()].map((c) => `${c.valor ? "+" : "-"}${c.marcaId}|${c.permiso}`).sort();

describe("cambiosDePlantilla", () => {
  it("suma solo lo que falta y no quita nada", () => {
    expect(resumen(base)).toEqual(["+a|expedicion.hoja_ruta"]);
  });
  it("con quitarResto deja solo la plantilla, sin tocar marcas que no se ven", () => {
    expect(resumen({ ...base, quitarResto: true })).toEqual(["+a|expedicion.hoja_ruta", "-a|ciclo.ver", "-b|ciclo.ver"]);
  });
  it("sin marcas elegidas no cambia nada, ni siquiera con quitarResto", () => {
    expect(resumen({ ...base, marcaIds: [], quitarResto: true })).toEqual([]);
  });
});

describe("mapearPlantilla", () => {
  it("ignora permisos que ya no existen y ordena por catálogo", () => {
    const p = mapearPlantilla({ id: "x", nombre: "n", descripcion: "", permisos: ["ciclo.ver", "viejo.permiso", "noecom.resumen"], marca_ids: [] });
    expect(p.permisos).toEqual(["noecom.resumen", "ciclo.ver"]);
  });
});
