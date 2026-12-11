import { describe, expect, it } from "vitest";

import { expandirExcel } from "@/lib/productividad/excel";
import type { ImportarExcelBody } from "@/schemas/productividad/productividad";

const body = (filas: ImportarExcelBody["filas"], extra: Partial<ImportarExcelBody> = {}): ImportarExcelBody => ({
  archivo: "historico.xlsx",
  nombres: ["AGUSTIN  LALANDA", " maria perez "],
  marcas: ["Awada", " RAPSODIA "],
  procesos: ["picking ecom", "GUARDADO"],
  filas,
  ...extra,
});

describe("expandirExcel", () => {
  it("expande las tuplas con nombres, marcas y procesos limpios", () => {
    const r = expandirExcel(body([[0, "2026-11-02", 0, 0, "ROPA", 10]]));
    expect(r).toEqual({
      ok: true,
      desde: "2026-11-02",
      hasta: "2026-11-02",
      filas: [
        {
          fecha: "2026-11-02",
          usuario: "AGUSTIN LALANDA",
          marca_wms: "AWADA",
          tipo_proceso: "PICKING ECOM",
          articulo: "ROPA",
          unidades: 10,
        },
      ],
    });
  });

  it("agrega por (fecha, usuario, marca, proceso, artículo) sumando unidades", () => {
    const r = expandirExcel(
      body([
        [0, "2026-11-02", 0, 0, "ROPA", 10],
        [0, "2026-11-02", 0, 0, "ROPA", 5],
        [0, "2026-11-02", 0, 0, "SHOES", 3],
        [1, "2026-11-02", 0, 0, "ROPA", 7],
        [0, "2026-11-03", 1, 1, "MATERIALES", 2],
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filas.map((f) => [f.usuario, f.fecha, f.marca_wms, f.tipo_proceso, f.articulo, f.unidades])).toEqual([
      ["AGUSTIN LALANDA", "2026-11-02", "AWADA", "PICKING ECOM", "ROPA", 15],
      ["AGUSTIN LALANDA", "2026-11-02", "AWADA", "PICKING ECOM", "SHOES", 3],
      ["MARIA PEREZ", "2026-11-02", "AWADA", "PICKING ECOM", "ROPA", 7],
      ["AGUSTIN LALANDA", "2026-11-03", "RAPSODIA", "GUARDADO", "MATERIALES", 2],
    ]);
  });

  it("une índices distintos que quedan iguales tras limpiar", () => {
    const r = expandirExcel(
      body(
        [
          [0, "2026-11-02", 0, 0, "ROPA", 1],
          [1, "2026-11-02", 1, 1, "ROPA", 2],
        ],
        { nombres: ["juan  gomez", "JUAN GOMEZ"], marcas: ["awada", "AWADA "], procesos: ["guardado", "Guardado"] },
      ),
    );
    expect(r.ok && r.filas).toEqual([
      expect.objectContaining({ usuario: "JUAN GOMEZ", marca_wms: "AWADA", tipo_proceso: "GUARDADO", unidades: 3 }),
    ]);
  });

  it("rango = fecha mínima .. máxima, sin importar el orden", () => {
    const r = expandirExcel(
      body([
        [0, "2026-10-15", 0, 0, "ROPA", 1],
        [0, "2026-09-01", 0, 0, "ROPA", 1],
        [0, "2026-11-30", 0, 0, "ROPA", 1],
      ]),
    );
    expect(r.ok && [r.desde, r.hasta]).toEqual(["2026-09-01", "2026-11-30"]);
  });

  it("índices fuera de rango → error con la fila", () => {
    expect(expandirExcel(body([[0, "2026-11-02", 0, 0, "ROPA", 1], [2, "2026-11-02", 0, 0, "ROPA", 1]]))).toEqual({
      ok: false,
      mensaje: expect.stringContaining("Fila 2"),
    });
    expect(expandirExcel(body([[0, "2026-11-02", 5, 0, "ROPA", 1]])).ok).toBe(false);
    expect(expandirExcel(body([[0, "2026-11-02", 0, 9, "ROPA", 1]])).ok).toBe(false);
  });

  it("marca o proceso vacíos tras limpiar → error", () => {
    expect(expandirExcel(body([[0, "2026-11-02", 0, 0, "ROPA", 1]], { marcas: ["   "] })).ok).toBe(false);
    expect(expandirExcel(body([[0, "2026-11-02", 0, 0, "ROPA", 1]], { procesos: [" "] })).ok).toBe(false);
  });

  it("usuario vacío → SIN USUARIO", () => {
    const r = expandirExcel(body([[0, "2026-11-02", 0, 0, "ROPA", 1]], { nombres: ["  "] }));
    expect(r.ok && r.filas[0]?.usuario).toBe("SIN USUARIO");
  });

  it("sin filas → error", () => {
    expect(expandirExcel(body([])).ok).toBe(false);
  });
});
