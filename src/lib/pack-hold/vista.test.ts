import { describe, expect, it } from "vitest";

import { TipoEventoSchema, type Evento, type Guia } from "@/schemas/pack-hold/packHold";

import {
  CATEGORIA_DE,
  diaArchivo,
  excelEventos,
  excelGuias,
  filtrarEventos,
  filtrarGuias,
  FILTROS_EVENTOS_VACIOS,
  FILTROS_GUIAS_VACIOS,
  leerLayout,
  planActivo,
  recogidasDe,
  resumirGuias,
  resumirSeleccion,
} from "./vista";

const pos = (posicion: string) => ({ posicion, registradaEn: "2026-12-28T13:05:00Z", registradaPor: "Ana Pérez" });

const guia = (cambios: Partial<Guia> = {}): Guia => ({
  cabId: 1,
  numero: 900101,
  cliente: "2233 CÓRDOBA CENTRO",
  clienteCodigo: "2233",
  creadaEn: "2026-12-26T13:00:00Z",
  diasHabiles: 2,
  cajas: 4,
  unidades: 80,
  estado: "sin_ubicar",
  posiciones: [],
  plan: null,
  ...cambios,
});

const GUIAS: Guia[] = [
  guia(),
  guia({ cabId: 2, numero: 900102, cajas: 3, estado: "ubicada", posiciones: [pos("N2-01-A"), pos("N2-02-A")] }),
  guia({
    cabId: 3,
    numero: 900103,
    cliente: "4455 SALTA",
    clienteCodigo: "4455",
    cajas: 5,
    estado: "en_plan",
    posiciones: [pos("N2-03-B")],
    plan: { id: 9, codigo: "PH-SALTA" },
  }),
];

const evento = (cambios: Partial<Evento> = {}): Evento => ({
  id: 1,
  tipo: "registrar_posicion",
  ok: true,
  mensaje: null,
  contenedor: "CAJA001",
  guia: 900102,
  posicion: "N2-01-A",
  plan: null,
  usuario: "Ana Pérez",
  en: "2026-12-28T13:05:00Z",
  ...cambios,
});

const EVENTOS: Evento[] = [
  evento(),
  evento({ id: 2, ok: false, mensaje: "La posición está ocupada." }),
  evento({ id: 3, tipo: "guia_despachada", usuario: null, contenedor: null }),
  evento({ id: 4, tipo: "crear_plan", plan: "PH-SALTA", guia: null, contenedor: null, posicion: null }),
];

describe("guías", () => {
  const ids = (cambios: Partial<typeof FILTROS_GUIAS_VACIOS>) =>
    filtrarGuias(GUIAS, { ...FILTROS_GUIAS_VACIOS, ...cambios }).map((g) => g.cabId);

  it("filtra por guía, cliente sin tildes, posición y estado", () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ texto: "900103" })).toEqual([3]);
    expect(ids({ texto: "cordoba" })).toEqual([1, 2]);
    expect(ids({ texto: "n2-02 -a" })).toEqual([2]);
    expect(ids({ estado: "sin_ubicar" })).toEqual([1]);
    expect(ids({ texto: "cordoba", estado: "en_plan" })).toEqual([]);
  });

  it("cuenta las guías en plan como ubicadas", () => {
    expect(resumirGuias(GUIAS)).toEqual({
      guias: 3,
      ubicadas: 2,
      enPlan: 1,
      sinUbicar: 1,
      posiciones: 3,
      cajas: 12,
      cajasUbicadas: 8,
    });
  });

  it("arma una hoja de guías y otra con una fila por posición", () => {
    const [guias, posiciones] = excelGuias(GUIAS);
    expect(guias?.filas).toHaveLength(4);
    expect(guias?.filas[2]).toContain("N2-01-A, N2-02-A");
    expect(posiciones?.filas).toHaveLength(4);
    expect(posiciones?.filas[3]?.slice(0, 3)).toEqual(["N2-03-B", 900103, "4455 SALTA"]);
  });
});

describe("planes", () => {
  it("detecta clientes mezclados", () => {
    expect(resumirSeleccion(GUIAS.slice(0, 2))).toEqual({ guias: 2, posiciones: 2, clientes: ["2233 CÓRDOBA CENTRO"] });
    expect(resumirSeleccion(GUIAS).clientes).toHaveLength(2);
    expect(resumirSeleccion([])).toEqual({ guias: 0, posiciones: 0, clientes: [] });
  });

  it("sabe cuáles están activos y cuánto se recogió", () => {
    expect(planActivo({ estado: "en_curso" })).toBe(true);
    expect(planActivo({ estado: "cancelado" })).toBe(false);
    expect(
      recogidasDe({
        posiciones: [
          { posicion: "A", guia: 1, ok: true },
          { posicion: "B", guia: 1, ok: false },
        ],
      })
    ).toBe(1);
  });
});

describe("eventos", () => {
  const ids = (cambios: Partial<typeof FILTROS_EVENTOS_VACIOS>) =>
    filtrarEventos(EVENTOS, { ...FILTROS_EVENTOS_VACIOS, ...cambios }).map((e) => e.id);

  it("todos los tipos tienen categoría", () => {
    for (const tipo of TipoEventoSchema.options) expect(CATEGORIA_DE[tipo]).toBeTruthy();
  });

  it("filtra por categoría, rechazados y texto", () => {
    expect(ids({ categoria: "rack" })).toEqual([1, 2, 3]);
    expect(ids({ categoria: "planes" })).toEqual([4]);
    expect(ids({ soloRechazados: true })).toEqual([2]);
    expect(ids({ texto: "wms" })).toEqual([3]);
    expect(ids({ texto: "ph-salta" })).toEqual([4]);
    expect(ids({ texto: "ocupada" })).toEqual([2]);
  });

  it("exporta WMS cuando no hay usuario", () => {
    const [hoja] = excelEventos(EVENTOS);
    expect(hoja?.filas).toHaveLength(5);
    expect(hoja?.filas[3]).toContain("WMS");
    expect(hoja?.filas[2]).toContain("Rechazado");
  });
});

describe("leerLayout", () => {
  it("usa la primera hoja con los encabezados, sin importar tildes, mayúsculas ni orden", () => {
    const leido = leerLayout([
      { filas: [["Notas"], ["algo"]] },
      {
        filas: [
          ["Reporte de posiciones"],
          ["ZONA", "Nave", "Ubicacion"],
          ["rack  nave 2", "2", " n2-01 -a "],
          ["Picking", "1", "P-01"],
        ],
      },
    ]);
    expect(leido.filas).toEqual([
      ["N2-01-A", "RACK NAVE 2", "2"],
      ["P-01", "PICKING", "1"],
    ]);
    expect(leido.zonas).toEqual([
      { zona: "PICKING", posiciones: 1 },
      { zona: "RACK NAVE 2", posiciones: 1 },
    ]);
  });

  it("acepta «Posición» y un archivo sin Nave", () => {
    expect(leerLayout([{ filas: [["Posición", "Zona"], ["A1", "Z"]] }]).filas).toEqual([["A1", "Z", ""]]);
  });

  it("cuenta repetidas, incompletas y excluidas; de las repetidas vale la última", () => {
    const leido = leerLayout([
      {
        filas: [
          ["Nave", "Ubicación", "Zona"],
          ["1", "A1", "Z1"],
          ["1", "a1", "Z2"],
          ["1", "A2", ""],
          ["1", "A3", "lolea"],
          [],
        ],
      },
    ]);
    expect(leido).toEqual({
      filas: [["A1", "Z2", "1"]],
      zonas: [{ zona: "Z2", posiciones: 1 }],
      repetidas: 1,
      incompletas: 1,
      excluidas: 1,
    });
  });

  it("explica por qué no se puede importar", () => {
    expect(() => leerLayout([{ filas: [["Código", "Zona"]] }])).toThrow("Revisá los títulos");
    expect(() => leerLayout([{ filas: [["Ubicación", "Zona"]] }])).toThrow("no tiene posiciones");
    expect(() => leerLayout([{ filas: [["Ubicación", "Zona"], ["X".repeat(61), "Z"]] }])).toThrow("demasiado largo");
  });
});

it("diaArchivo usa la fecha de Argentina", () => {
  expect(diaArchivo(Date.parse("2026-12-30T01:00:00Z"))).toBe("2026-12-29");
});
