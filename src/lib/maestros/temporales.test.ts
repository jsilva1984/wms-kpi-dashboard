import { describe, expect, it } from "vitest";

import { hoyArgentina } from "@/lib/reglas/ecom";

import { aplicarTemporal, esVigente, fechaCorta, mensajeActivar, mensajeGuardar, regiaEl } from "./temporales";

describe("esVigente", () => {
  const hoy = "2026-12-24";

  it("inactivo nunca es vigente", () => {
    expect(esVigente({ activo: false, hasta: null }, hoy)).toBe(false);
    expect(esVigente({ activo: false, hasta: "2026-12-31" }, hoy)).toBe(false);
  });

  it("activo sin hasta es vigente", () => {
    expect(esVigente({ activo: true, hasta: null }, hoy)).toBe(true);
  });

  it("hasta inclusive: vigente el mismo día, vencido al día siguiente", () => {
    expect(esVigente({ activo: true, hasta: "2026-12-24" }, hoy)).toBe(true);
    expect(esVigente({ activo: true, hasta: "2026-12-25" }, hoy)).toBe(true);
    expect(esVigente({ activo: true, hasta: "2026-12-23" }, hoy)).toBe(false);
  });

  it("cruce de año", () => {
    expect(esVigente({ activo: true, hasta: "2027-01-01" }, "2026-12-31")).toBe(true);
    expect(esVigente({ activo: true, hasta: "2026-12-31" }, "2027-01-01")).toBe(false);
  });

  it("con hoy en Argentina (UTC-3): 02:00 UTC del 25 es todavía el 24", () => {
    const hoyAr = hoyArgentina(new Date("2026-12-25T02:00:00Z"));
    expect(hoyAr).toBe("2026-12-24");
    expect(esVigente({ activo: true, hasta: "2026-12-24" }, hoyAr)).toBe(true);
    expect(esVigente({ activo: true, hasta: "2026-12-24" }, hoyArgentina(new Date("2026-12-25T03:00:00Z")))).toBe(false);
  });
});

describe("regiaEl", () => {
  it("desde el día de activación hasta el vencimiento; el fin de semana cuenta como el lunes", () => {
    const t = { desde: "2026-12-21", hasta: "2026-12-30" };
    const dias = ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-30", "2026-12-31"];
    expect(dias.map((d) => regiaEl(t, d))).toEqual([false, true, true, true, true, false]);
    expect(regiaEl({ desde: "2026-12-21", hasta: null }, "2027-01-15")).toBe(true);
    expect(regiaEl({ desde: "2026-12-21", hasta: "2026-12-25" }, "2026-12-26")).toBe(false);
  });
});

describe("aplicarTemporal", () => {
  const base = new Map<string, readonly string[]>([
    ["100", ["Lunes"]],
    ["200", ["Martes", "Jueves"]],
    ["300", ["Miércoles"]],
  ]);

  it("sin miembros devuelve una copia igual", () => {
    const r = aplicarTemporal(base, []);
    expect(r).toEqual(new Map([["100", ["Lunes"]], ["200", ["Martes", "Jueves"]], ["300", ["Miércoles"]]]));
    expect(r).not.toBe(base);
  });

  it("reemplaza por UN grupo (aunque tuviera varios) y deja el resto igual", () => {
    const r = aplicarTemporal(base, [
      { codigoCliente: "200", grupo: "Lunes 29 Especial" },
      { codigoCliente: "100", grupo: "Martes" },
    ]);
    expect(r.get("100")).toEqual(["Martes"]);
    expect(r.get("200")).toEqual(["Lunes 29 Especial"]);
    expect(r.get("300")).toEqual(["Miércoles"]);
  });

  it("agrega códigos que no tenían grupo base", () => {
    const r = aplicarTemporal(base, [{ codigoCliente: "999", grupo: "Viernes" }]);
    expect(r.get("999")).toEqual(["Viernes"]);
    expect(r.size).toBe(4);
  });

  it("no muta la entrada", () => {
    const listaOriginal = ["Martes", "Jueves"];
    const entrada = new Map<string, string[]>([["200", listaOriginal]]);
    const r = aplicarTemporal(entrada, [{ codigoCliente: "999", grupo: "Viernes" }]);
    r.get("200")?.push("X");
    expect(entrada.size).toBe(1);
    expect(listaOriginal).toEqual(["Martes", "Jueves"]);
  });

  it("ignora grupo vacío y recorta espacios", () => {
    const r = aplicarTemporal(base, [
      { codigoCliente: "100", grupo: "   " },
      { codigoCliente: "300", grupo: "  Viernes " },
    ]);
    expect(r.get("100")).toEqual(["Lunes"]);
    expect(r.get("300")).toEqual(["Viernes"]);
  });
});

describe("mensajes", () => {
  it("fechaCorta", () => {
    expect(fechaCorta("2026-12-31")).toBe("31/12/2026");
    expect(fechaCorta("x")).toBe("x");
  });

  it("activar vigente", () => {
    expect(
      mensajeActivar({ nombre: "Fiestas", activo: true, vigente: true, hasta: null, cambios: 47 }),
    ).toBe("Temporal «Fiestas» activado: 47 clientes cambian de grupo.");
    expect(
      mensajeActivar({ nombre: "Fiestas", activo: true, vigente: true, hasta: "2027-01-02", cambios: 1 }),
    ).toBe("Temporal «Fiestas» activado hasta el 02/01/2027: 1 cliente cambia de grupo.");
  });

  it("activar vencido", () => {
    expect(
      mensajeActivar({ nombre: "Fiestas", activo: true, vigente: false, hasta: "2026-12-01", cambios: 5 }),
    ).toBe("Temporal «Fiestas» activado, pero venció el 01/12/2026: no se aplica.");
  });

  it("desactivar", () => {
    expect(
      mensajeActivar({ nombre: "Fiestas", activo: false, vigente: false, hasta: null, cambios: 5 }),
    ).toBe("Temporal «Fiestas» desactivado: los clientes vuelven a su grupo base.");
  });

  it("guardar", () => {
    expect(mensajeGuardar({ nombre: "Fiestas", cambios: 3 }, false)).toBe("Temporal «Fiestas» guardado.");
    expect(mensajeGuardar({ nombre: "Fiestas", cambios: 3 }, true)).toBe(
      "Temporal «Fiestas» guardado y aplicado: 3 clientes cambian de grupo.",
    );
  });
});
