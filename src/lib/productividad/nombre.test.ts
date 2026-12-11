import { describe, expect, it } from "vitest";

import { nombreUsuarioWms, SIN_USUARIO } from "@/lib/productividad/nombre";

describe("nombreUsuarioWms", () => {
  it("no repite el apellido si el nombre ya lo trae (doble espacio del WMS)", () => {
    expect(nombreUsuarioWms("AGUSTIN  LALANDA", "LALANDA")).toBe("AGUSTIN LALANDA");
  });

  it("agrega el apellido si el nombre no lo trae", () => {
    expect(nombreUsuarioWms("Agustin", "Lalanda")).toBe("AGUSTIN LALANDA");
  });

  it("colapsa espacios, recorta y pasa a mayúsculas", () => {
    expect(nombreUsuarioWms("  maria\t de  los angeles ", "  perez  ")).toBe(
      "MARIA DE LOS ANGELES PEREZ",
    );
  });

  it("compara el apellido ya limpio (espacios y mayúsculas)", () => {
    expect(nombreUsuarioWms("JUAN DE LA  CRUZ", "de la cruz")).toBe("JUAN DE LA CRUZ");
  });

  it("solo omite el apellido si es una palabra final completa", () => {
    expect(nombreUsuarioWms("ANA MARTIN", "TIN")).toBe("ANA MARTIN TIN");
  });

  it("nombre igual al apellido → una sola vez", () => {
    expect(nombreUsuarioWms("LALANDA", "LALANDA")).toBe("LALANDA");
  });

  it("solo nombre o solo apellido", () => {
    expect(nombreUsuarioWms("CARLOS", "")).toBe("CARLOS");
    expect(nombreUsuarioWms("", "GOMEZ")).toBe("GOMEZ");
    expect(nombreUsuarioWms(null, " gomez ")).toBe("GOMEZ");
  });

  it("vacío → SIN USUARIO", () => {
    expect(nombreUsuarioWms("", "")).toBe(SIN_USUARIO);
    expect(nombreUsuarioWms("   ", undefined)).toBe(SIN_USUARIO);
    expect(nombreUsuarioWms(null, null)).toBe("SIN USUARIO");
  });
});
