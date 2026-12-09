import { describe, expect, it } from "vitest";

import { rangoUltimosDias, semanasConDatosDe, semanasDelAnio } from "@/lib/reglas/semanas";

describe("semanasDelAnio", () => {
  it("la semana 1 de 2026 contiene el 1/1 y arranca el domingo anterior", () => {
    const [s1] = semanasDelAnio(2026);
    expect(s1).toEqual({
      numero: 1,
      desde: "2025-12-28",
      hasta: "2026-01-03",
      label: "Semana 1 • 2026 (28/12 - 03/01)",
    });
    expect(s1.desde <= "2026-01-01" && "2026-01-01" <= s1.hasta).toBe(true);
  });

  it("numeración continua, domingo a sábado, hasta cubrir el 31/12", () => {
    const semanas = semanasDelAnio(2026);
    const ultima = semanas[semanas.length - 1];
    expect(ultima.desde <= "2026-12-31" && "2026-12-31" <= ultima.hasta).toBe(true);
    semanas.forEach((s, i) => {
      expect(s.numero).toBe(i + 1);
      expect(new Date(`${s.desde}T00:00:00Z`).getUTCDay()).toBe(0);
      expect(new Date(`${s.hasta}T00:00:00Z`).getUTCDay()).toBe(6);
    });
  });
});

describe("semanasConDatosDe", () => {
  it("deja solo las semanas con datos e ignora SIN FECHA", () => {
    const semanas = semanasConDatosDe(["2026-12-09", "SIN FECHA", "2026-12-01"]);
    expect(semanas.map((s) => [s.desde, s.hasta])).toEqual([
      ["2026-11-29", "2026-12-05"],
      ["2026-12-06", "2026-12-12"],
    ]);
    expect(semanasConDatosDe(["SIN FECHA"])).toEqual([]);
  });
});

describe("rangoUltimosDias", () => {
  it("[hoy − (n−1), hoy] incluyendo hoy", () => {
    expect(rangoUltimosDias(7, "2026-12-09")).toEqual({ desde: "2026-12-03", hasta: "2026-12-09" });
    expect(rangoUltimosDias(30, "2026-12-09")).toEqual({ desde: "2026-11-10", hasta: "2026-12-09" });
    expect(rangoUltimosDias(1, "2026-03-01")).toEqual({ desde: "2026-03-01", hasta: "2026-03-01" });
  });
});
