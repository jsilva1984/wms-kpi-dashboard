import { describe, expect, it } from "vitest";

import { consolidarPorFecha, subtotal } from "@/lib/noecom/porFecha";
import { metricas } from "@/lib/reglas/noecom";
import type { FilaPorFecha } from "@/schemas/noecom/noecom";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function fila(p: Partial<FilaPorFecha> & Pick<FilaPorFecha, "fecha" | "marcaId">): FilaPorFecha {
  return { canal: "C1", grupo: "G1", tipoPedido: "STD", uni: 0, pick: 0, sep: 0, ...p };
}

describe("consolidarPorFecha", () => {
  it("suma por (fecha, marca) ignorando canal, grupo y tipo", () => {
    const r = consolidarPorFecha([
      fila({ fecha: "2026-12-07", marcaId: A, canal: "C1", grupo: "G1", uni: 10, pick: 5, sep: 2 }),
      fila({ fecha: "2026-12-07", marcaId: A, canal: "C2", grupo: "G2", tipoPedido: "REMA", uni: 4, pick: 4, sep: 4 }),
      fila({ fecha: "2026-12-07", marcaId: B, uni: 3, pick: 0, sep: 0 }),
    ]);
    expect(r).toEqual([
      { fecha: "2026-12-07", marcaId: A, uni: 14, pick: 9, sep: 6 },
      { fecha: "2026-12-07", marcaId: B, uni: 3, pick: 0, sep: 0 },
    ]);
  });

  it("ordena por fecha desc con sin fecha al final y, dentro de la fecha, uni desc", () => {
    const r = consolidarPorFecha([
      fila({ fecha: null, marcaId: A, uni: 100 }),
      fila({ fecha: "2026-12-01", marcaId: A, uni: 1 }),
      fila({ fecha: "2026-12-07", marcaId: A, uni: 2 }),
      fila({ fecha: "2026-12-07", marcaId: B, uni: 50 }),
    ]);
    expect(r.map((x) => [x.fecha, x.marcaId])).toEqual([
      ["2026-12-07", B],
      ["2026-12-07", A],
      ["2026-12-01", A],
      [null, A],
    ]);
  });

  it("las filas sin fecha de la misma marca se consolidan juntas", () => {
    const r = consolidarPorFecha([
      fila({ fecha: null, marcaId: A, uni: 1 }),
      fila({ fecha: null, marcaId: A, uni: 2 }),
    ]);
    expect(r).toEqual([{ fecha: null, marcaId: A, uni: 3, pick: 0, sep: 0 }]);
  });
});

describe("subtotal", () => {
  it("suma y deja las eficiencias para metricas() sobre los totales", () => {
    const s = subtotal([
      { uni: 10, pick: 10, sep: 0 },
      { uni: 30, pick: 0, sep: 0 },
    ]);
    expect(s).toEqual({ uni: 40, pick: 10, sep: 0 });
    // 25%, no el promedio de 100% y 0%.
    expect(metricas(s).eficPick).toBe(25);
  });

  it("vacío → ceros", () => {
    expect(subtotal([])).toEqual({ uni: 0, pick: 0, sep: 0 });
  });
});
