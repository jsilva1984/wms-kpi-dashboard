import { describe, expect, it } from "vitest";

import {
  esArchivoRemanente,
  normalizarNombreArchivo,
  parseNumeroRemanente,
  pedidosRemanentes,
  resumenRemanentes,
  type LineasRemRpc,
} from "@/lib/remanentes/calcular";

describe("parseNumeroRemanente", () => {
  it("lee marca, temporada y REMA por tokens", () => {
    expect(parseNumeroRemanente("CI- CQ REMA INV PRENDAS 28-10 - 1316")).toEqual({
      marca: "CQQTQ",
      temporada: "INVIERNO",
      esRemanente: true,
    });
    expect(parseNumeroRemanente("CI-1 chk rema ver shoes")).toMatchObject({ marca: "CHEEKY", temporada: "VERANO" });
    expect(parseNumeroRemanente("CI_CHK_VER")).toEqual({ marca: "CHEEKY", temporada: "VERANO", esRemanente: false });
    expect(parseNumeroRemanente("REMANENTE AW")).toMatchObject({ marca: "AWADA", esRemanente: false });
  });
});

describe("pedidosRemanentes", () => {
  it("toma los REMA y los manuales (sin mayúsculas ni espacios dobles) y avisa los manuales que faltan", () => {
    const r = pedidosRemanentes(
      ["CI- CQ REMA INV PRENDAS 28-10 - 1316", "CI_CHK_VER", "CI-  ESPECIAL  CHK", "OTRO"],
      ["ci- especial chk", "NO EXISTE"],
    );
    expect(r.pedidos).toEqual(["CI-  ESPECIAL  CHK", "CI- CQ REMA INV PRENDAS 28-10 - 1316"]);
    expect(r.manualesNoEncontrados).toEqual(["NO EXISTE"]);
    expect(esArchivoRemanente("CI-  ESPECIAL  CHK", new Set([normalizarNombreArchivo("ci- especial chk")]))).toBe(true);
  });
});

describe("resumenRemanentes", () => {
  const rpc: LineasRemRpc = {
    numeros: ["CI- CQ REMA INV A", "CI- CQ REMA INV B", "CI_CHK_VER"],
    grupos: ["", "REMERAS"],
    filas: [
      // El archivo no-REMA aparece primero con otro stock: no debe "robar" el stock del SKU.
      [2, 1, "SKU1", 5, 0, 5, 999],
      [0, 1, "SKU1", 10, 2, 8, 6],
      [1, 1, "SKU1", 4, 0, 4, 6],
      [1, 0, null, 3, 0, 3, 2],
      [0, 1, "SKU2", 1, 0, 1, 2_000_000],
    ],
    manuales: [],
    ocultos: [],
  };

  it("ignora archivos no remanentes y deduplica el stock por SKU", () => {
    const filas = resumenRemanentes(rpc);
    expect(filas.some((f) => f.archivo === "CI_CHK_VER")).toBe(false);
    const a = filas.find((f) => f.archivo === "CI- CQ REMA INV A" && f.grupo === "REMERAS");
    const b = filas.find((f) => f.archivo === "CI- CQ REMA INV B" && f.grupo === "REMERAS");
    // SKU1: stockReal 6 (primera aparición remanente). A: min(8,6)=6, stock 6. B: min(4,6)=4, stock 0.
    // SKU2: stock > 1M → 0.
    expect(a).toMatchObject({ marca: "CQQTQ", temporada: "INVIERNO", pedidas: 11, aRepartir: 6, stock: 6 });
    expect(b).toMatchObject({ pedidas: 4, aRepartir: 4, stock: 0 });
    // Fila sin SKU: suma su propio stock.
    expect(filas.find((f) => f.archivo === "CI- CQ REMA INV B" && f.grupo === "SIN GRUPO")).toMatchObject({ aRepartir: 2, stock: 2 });
  });

  it("un archivo manual sin REMA cuenta como remanente", () => {
    const filas = resumenRemanentes({ ...rpc, manuales: ["ci_chk_ver"] });
    expect(filas.some((f) => f.archivo === "CI_CHK_VER")).toBe(true);
  });
});
