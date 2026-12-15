import { describe, expect, it } from "vitest";

import {
  coleccionesDesdeLineas,
  decodificarLineas,
  fechaCreacionIso,
  filasDesdeCsv,
  parseNumero,
  prefijosDeSku,
  resumenDesdeLineas,
  type LineasRpc,
} from "@/lib/carga-inicial/calcular";
import { pedidosCargaInicial } from "@/lib/carga-inicial/ingesta";

// Datos sintéticos con la forma real del CSV de Resumen CI (2026-12-14).
const CSV =
  '"Numero";"Curva";"Fecha creacion";"#SKU";"Master";"Descripcion";"Grupo";"Origen";"Cod color";"Color";"Cod talle";"Talle";"Pedidas";"Distribuidas";"Pendientes";"Stock SP";"Stock";"Reservado";"Stock Total"\r\n' +
  '"CI_AWA_VER";"1ra ETAPA";"2026-07-30 02:00:28.0";"OAW00061%02U";"OAW00061";"VELA; AMALFI";"DECO";"PPN-AWA";"02";"CRUDO   ";"U";"U";"30";"0";"30";"0";"0";"0";"12"\r\n' +
  '"CI_AWA_VER";"";"";"OAW00062%01U";"";"";"";"";"";"";"";"";"10";"4";"6";"";"";"";"2000000"\r\n';

describe("parseNumero", () => {
  it("decodifica marca y temporada por posición", () => {
    expect(parseNumero("CI_CHK_VER")).toEqual({ marca: "CHEEKY", temporada: "VERANO" });
    expect(parseNumero("CI_CQQ_INV_2")).toEqual({ marca: "CQQTQ", temporada: "INVIERNO" });
    expect(parseNumero("CI_AWA_OTO")).toEqual({ marca: "AWADA", temporada: "OTO" });
    expect(parseNumero("CI")).toEqual({ marca: "SIN MARCA", temporada: "SIN TEMPORADA" });
  });
});

describe("filasDesdeCsv", () => {
  it("lee el CSV Completo con comillas y ; dentro de un campo", () => {
    const filas = filasDesdeCsv(CSV);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({
      numero: "CI_AWA_VER",
      curva: "1ra ETAPA",
      fecha_creacion: "2026-07-30T02:00:28-03:00",
      sku: "OAW00061%02U",
      descripcion: "VELA; AMALFI",
      color: "CRUDO",
      pedidas: 30,
      pendientes: 30,
      stock_total: 12,
    });
    expect(filas[1]).toMatchObject({ curva: null, fecha_creacion: null, stock_sp: 0, stock_total: 2000000 });
  });
  it("falla si faltan columnas clave", () => {
    expect(() => filasDesdeCsv('"Numero";"Curva"\r\n"CI_X_Y";"A"\r\n')).toThrow(/pedidas/);
  });
  it("fecha con otro formato → null", () => {
    expect(fechaCreacionIso("30/07/2026")).toBeNull();
  });
});

describe("pedidosCargaInicial", () => {
  it("toma solo CI_<MARCA>_<TEMP> sin repetir y deja afuera los REMA", () => {
    expect(
      pedidosCargaInicial([
        { numero: "CI_CHK_VER" },
        { numero: "CI- CQ REMA INV PRENDAS 28-10 - 1316" },
        { numero: "CI_CQQ_INV" },
        { numero: "CI_CHK_VER" },
        { numero: "OTRO" },
      ]),
    ).toEqual(["CI_CHK_VER", "CI_CQQ_INV"]);
  });
});

const RPC: LineasRpc = {
  numeros: ["CI_AWA_VER", "CI_CHK_INV"],
  curvas: ["", "1ra etapa"],
  grupos: ["", "DECO"],
  filas: [
    [0, 1, 1, "OAW00061%02U", 30, 0, 30, 12],
    [0, 0, 0, "OAW00062%01U", 10, 4, 6, 2_000_000],
    [1, 1, 1, "V2704701%15S", 5, 5, 0, 100],
    [1, 1, 1, "V2704701%16M", 7, 2, 5, 3],
  ],
};

describe("resumenDesdeLineas", () => {
  const lineas = decodificarLineas(RPC);
  it("aplica tope de stock, a repartir por línea y SIN CURVA / SIN GRUPO", () => {
    expect(lineas[1]).toMatchObject({ curva: "SIN CURVA", grupo: "SIN GRUPO", stock: 0, aRepartir: 0 });
    expect(lineas[0]).toMatchObject({ curva: "1RA ETAPA", aRepartir: 12, stock: 12 });
  });
  it("agrega por marca·curva·grupo·temporada y por pedido", () => {
    const { filas, archivos } = resumenDesdeLineas(lineas);
    expect(filas).toHaveLength(3);
    expect(archivos.map((a) => a.archivo)).toEqual(["CI_AWA_VER", "CI_CHK_INV"]);
    expect(archivos[0]).toMatchObject({ marca: "AWADA", pedidas: 40, distribuidas: 4, aRepartir: 12, stock: 12 });
    // 2 líneas: min(0,100) + min(5,3) = 3 (sobre totales daría min(5,103) = 5).
    expect(archivos[1]).toMatchObject({ marca: "CHEEKY", temporada: "INVIERNO", pedidas: 12, aRepartir: 3, stock: 103 });
  });
});

describe("colecciones", () => {
  it("prefijos por separador", () => {
    expect(prefijosDeSku("v2704701%15s")).toEqual(["V2704701%15S", "V2704701"]);
  });
  it("artículo base agrupa todas las variantes; artículo con % solo ese color", () => {
    const lineas = decodificarLineas(RPC);
    const { filas, articulosPorColeccion } = coleccionesDesdeLineas(lineas, [
      { articulo: "v2704701", observacion: "BASICOS" },
      { articulo: "V2704701%15", observacion: "ROJOS" },
      { articulo: "NOEXISTE", observacion: "VACIA" },
    ]);
    const basicos = filas.filter((f) => f.coleccion === "BASICOS");
    const rojos = filas.filter((f) => f.coleccion === "ROJOS");
    expect(basicos.reduce((s, f) => s + f.pedidas, 0)).toBe(12);
    expect(rojos.reduce((s, f) => s + f.pedidas, 0)).toBe(5);
    expect(articulosPorColeccion).toEqual({ BASICOS: 1, ROJOS: 1, VACIA: 1 });
  });
});
