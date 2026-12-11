import { describe, expect, it } from "vitest";

import {
  articuloDeHoja,
  articuloDeTipo,
  leerExcel,
  parsearFecha,
  parsearUnidades,
} from "@/lib/productividad/leerExcel";
import { ImportarExcelBodySchema } from "@/schemas/productividad/productividad";

const ENC = ["usuario_nombre", "fecha", "marca", "tipo_proceso", "unidades"];

describe("articuloDeHoja / articuloDeTipo", () => {
  it("clasifica la hoja por nombre", () => {
    expect(articuloDeHoja("Grupo C")).toBe("SHOES");
    expect(articuloDeHoja("grupoc")).toBe("SHOES");
    expect(articuloDeHoja("Calzado 2025")).toBe("SHOES");
    expect(articuloDeHoja("Grupo B")).toBe("MATERIALES");
    expect(articuloDeHoja("Packaging")).toBe("MATERIALES");
    expect(articuloDeHoja("Grupo A")).toBe("ROPA");
    expect(articuloDeHoja("Hoja1")).toBe("ROPA");
  });

  it("clasifica por columna tipo o devuelve null", () => {
    expect(articuloDeTipo("Shoes")).toBe("SHOES");
    expect(articuloDeTipo("calzado")).toBe("SHOES");
    expect(articuloDeTipo("Materiales empaque")).toBe("MATERIALES");
    expect(articuloDeTipo("Promocion")).toBe("MATERIALES");
    expect(articuloDeTipo("Apparel")).toBe("ROPA");
    expect(articuloDeTipo("Indumentaria")).toBe("ROPA");
    expect(articuloDeTipo("otro")).toBeNull();
  });
});

describe("parsearFecha", () => {
  it("serial de Excel", () => {
    expect(parsearFecha("45000")).toBe("2023-03-15");
    expect(parsearFecha("45000.75")).toBe("2023-03-15");
    expect(parsearFecha("19999")).toBeNull();
    expect(parsearFecha("80001")).toBeNull();
  });

  it("ISO y dd/mm/yyyy", () => {
    expect(parsearFecha("2026-11-03T00:00:00")).toBe("2026-11-03");
    expect(parsearFecha("3/11/2026")).toBe("2026-11-03");
    expect(parsearFecha("03/11/26")).toBe("2026-11-03");
    expect(parsearFecha("31/02/2026")).toBeNull();
    expect(parsearFecha("")).toBeNull();
    expect(parsearFecha("ayer")).toBeNull();
  });
});

describe("parsearUnidades", () => {
  it("número finito ≥ 0 redondeado", () => {
    expect(parsearUnidades("12")).toBe(12);
    expect(parsearUnidades(" 7.6 ")).toBe(8);
    expect(parsearUnidades("0")).toBe(0);
    expect(parsearUnidades("")).toBeNull();
    expect(parsearUnidades("-3")).toBeNull();
    expect(parsearUnidades("abc")).toBeNull();
  });
});

describe("leerExcel", () => {
  it("busca el encabezado en las primeras 10 filas e ignora hojas sin él", () => {
    const r = leerExcel(
      [
        {
          nombre: "Grupo A",
          filas: [
            ["Reporte de productividad"],
            [],
            [" Usuario_Nombre ", "FECHA", "marca", "tipo_proceso", "unidades"],
            ["juan   perez ", "45000", " fly  shoes ", "picking  ecom", "10"],
          ],
        },
        { nombre: "Notas", filas: [["texto libre"]] },
      ],
      "historico.xlsx",
    );
    expect(r.hojas).toEqual([
      {
        nombre: "Grupo A",
        estado: "ok",
        filas: 1,
        duplicadas: 0,
        invalidas: 0,
        desde: "2023-03-15",
        hasta: "2023-03-15",
        articulo: "ROPA",
      },
      {
        nombre: "Notas",
        estado: "ignorada",
        filas: 0,
        duplicadas: 0,
        invalidas: 0,
        desde: null,
        hasta: null,
        articulo: null,
      },
    ]);
    expect(r.body).toEqual({
      archivo: "historico.xlsx",
      nombres: ["juan perez"],
      marcas: ["FLY SHOES"],
      procesos: ["PICKING ECOM"],
      filas: [[0, "2023-03-15", 0, 0, "ROPA", 10]],
    });
  });

  it("cuenta inválidas, salta filas vacías y arma diccionarios compartidos", () => {
    const r = leerExcel(
      [
        {
          nombre: "Grupo C",
          filas: [
            ENC,
            ["ANA", "2026-11-01", "FLY", "GUARDADO", "5"],
            ["", "", "", "", ""],
            ["ANA", "2026-11-02", "FLY", "GUARDADO", "3"],
            ["BETO", "no-fecha", "FLY", "GUARDADO", "3"],
            ["BETO", "2026-11-02", "", "GUARDADO", "3"],
            ["BETO", "2026-11-02", "FLY", "GUARDADO", ""],
          ],
        },
      ],
      "x.xlsx",
    );
    expect(r.hojas[0]).toMatchObject({ estado: "ok", filas: 2, invalidas: 3, articulo: "SHOES" });
    expect(r.body?.nombres).toEqual(["ANA"]);
    expect(r.body?.filas).toEqual([
      [0, "2026-11-01", 0, 0, "SHOES", 5],
      [0, "2026-11-02", 0, 0, "SHOES", 3],
    ]);
    expect(r.desde).toBe("2026-11-01");
    expect(r.hasta).toBe("2026-11-02");
    expect(r.filas).toBe(2);
  });

  it("la columna tipo gana sobre el nombre de la hoja si se reconoce", () => {
    const r = leerExcel(
      [
        {
          nombre: "Grupo A",
          filas: [
            [...ENC, "tipo"],
            ["ANA", "2026-11-01", "FLY", "PICKING", "1", "Shoes"],
            ["ANA", "2026-11-01", "FLY", "PICKING", "2", "Materiales"],
            ["ANA", "2026-11-01", "FLY", "PICKING", "3", "desconocido"],
          ],
        },
      ],
      "x.xlsx",
    );
    expect(r.hojas[0]?.articulo).toBe("según columna TIPO");
    expect(r.body?.filas.map((f) => f[4])).toEqual(["SHOES", "MATERIALES", "ROPA"]);
  });

  it("descarta las claves marca|fecha|artículo que ya trajo una hoja anterior", () => {
    const r = leerExcel(
      [
        {
          nombre: "Grupo A",
          filas: [ENC, ["ANA", "2026-11-01", "FLY", "PICKING", "1"]],
        },
        {
          nombre: "Grupo A (copia)",
          filas: [
            ENC,
            ["BETO", "2026-11-01", "fly", "PICKING", "9"],
            ["BETO", "2026-11-01", "FLY", "GUARDADO", "9"],
            ["BETO", "2026-11-02", "FLY", "PICKING", "4"],
          ],
        },
        {
          nombre: "Grupo C",
          filas: [ENC, ["ANA", "2026-11-01", "FLY", "PICKING", "2"]],
        },
      ],
      "x.xlsx",
    );
    expect(r.hojas.map((h) => [h.filas, h.duplicadas])).toEqual([
      [1, 0],
      [1, 2],
      [1, 0],
    ]);
    expect(r.filas).toBe(3);
  });

  it("hoja con encabezado y sin filas válidas → 'sin filas'; sin filas → body null", () => {
    const r = leerExcel([{ nombre: "Grupo B", filas: [ENC, ["", "x", "", "", ""]] }], "x.xlsx");
    expect(r.hojas[0]).toMatchObject({ estado: "sin filas", invalidas: 1, articulo: "MATERIALES" });
    expect(r.body).toBeNull();
    expect(r.desde).toBeNull();
  });

  it("el body cumple el contrato", () => {
    const r = leerExcel(
      [{ nombre: "Grupo A", filas: [ENC, ["ANA", "01/12/2026", "FLY", "PICKING", "4"]] }],
      "a".repeat(300),
    );
    expect(ImportarExcelBodySchema.safeParse(r.body).success).toBe(true);
    expect(r.body?.archivo).toHaveLength(200);
  });
});
