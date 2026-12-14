import { describe, expect, it } from "vitest";

import { separarImposibles, UNIDADES_MAX_JORNADA } from "@/lib/productividad/analisis";
import type { FilaCore } from "@/lib/productividad/core";

const f = (o: Partial<FilaCore>): FilaCore => ({ n: "Ana Gómez", d: "2026-06-01", m: "CHEEKY", p: "CONTEO CICLICO", a: "ROPA", u: 40, ...o });

describe("separarImposibles", () => {
  it("excluye la jornada operario · día · proceso que supera el tope (todas sus filas)", () => {
    const filas = [
      f({ u: 260_876_842 }),
      f({ m: "CQQTQ", u: 10 }), // misma jornada, otra marca: también sale
      f({ d: "2026-06-02", u: 40 }),
      f({ p: "INGRESO", u: 776_519 }), // recepción grande real: queda
    ];
    const r = separarImposibles(filas);
    expect(r.validas).toHaveLength(2);
    expect(r.excluidas).toEqual([{ n: "Ana Gómez", d: "2026-06-01", p: "CONTEO CICLICO", u: 260_876_852 }]);
  });

  it("suma marcas y artículos de la jornada y agrupa el nombre sin acentos ni espacios", () => {
    const r = separarImposibles([
      f({ n: "ANA  GOMEZ", u: UNIDADES_MAX_JORNADA / 2 + 1, a: "MATERIALES" }),
      f({ u: UNIDADES_MAX_JORNADA / 2 }),
    ]);
    expect(r.validas).toHaveLength(0);
    expect(r.excluidas).toHaveLength(1);
  });

  it("sin cantidades imposibles no excluye nada", () => {
    const filas = [f({}), f({ d: "2026-06-03", u: UNIDADES_MAX_JORNADA })]; // justo en el tope: queda
    expect(separarImposibles(filas)).toEqual({ validas: filas, excluidas: [] });
  });
});
