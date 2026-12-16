import { describe, expect, it } from "vitest";
import { diaHoraCorta } from "./comunes";

describe("diaHoraCorta", () => {
  it("usa 24 h en hora AR (14:58, no 02:58)", () => {
    expect(diaHoraCorta(new Date("2026-12-16T17:58:00Z"))).toBe("16/12 14:58");
  });

  it("la medianoche AR es 00, no 24", () => {
    expect(diaHoraCorta(new Date("2026-12-17T03:05:00Z"))).toBe("17/12 00:05");
  });
});
