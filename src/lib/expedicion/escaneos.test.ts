import { describe, expect, it } from "vitest";

import type { Escaneo } from "@/schemas/expedicion/controlBultos";

import {
  excelEscaneos,
  filtrarEscaneos,
  minutosDe,
  resumirEscaneos,
  separarBultos,
  textoSinEscanear,
  type FiltrosEscaneos,
} from "./escaneos";

const escaneo = (cambios: Partial<Escaneo> = {}): Escaneo => ({
  id: 1,
  hojaId: 12,
  hojaFecha: "2026-12-28",
  local: { codigo: "1112", nombre: "CÓRDOBA SHOPPING" },
  iniciadoPor: "Ana Pérez",
  iniciadoEn: "2026-12-28T13:05:00Z",
  finalizadoEn: "2026-12-28T13:17:00Z",
  resultado: "completo",
  avisos: [],
  bultos: [
    { codigo: "CAJA-A1", tipo: "guia", referencia: "111902", leidoEn: "2026-12-28T13:06:00Z", leidoPor: "Ana Pérez" },
  ],
  ajenos: [],
  ...cambios,
});

const LISTA: Escaneo[] = [
  escaneo(),
  escaneo({
    id: 2,
    hojaId: 7,
    local: { codigo: "1017", nombre: "ARCOS" },
    iniciadoPor: null,
    resultado: "incompleto",
    avisos: ["La guía 5 trae menos códigos que cajas."],
    bultos: [
      { codigo: "interlocal-04214", tipo: "interlocal", referencia: "5101", leidoEn: null, leidoPor: null },
      { codigo: "interlocal-04215", tipo: "interlocal", referencia: "5101", leidoEn: "2026-12-28T13:07:00Z", leidoPor: "Beto" },
    ],
    ajenos: [{ codigo: "OTRA-9", leidoEn: "2026-12-28T13:08:00Z", leidoPor: null }],
  }),
  escaneo({
    id: 3,
    hojaId: 30,
    local: { codigo: "1200", nombre: "UNICENTER" },
    iniciadoPor: "Carla",
    finalizadoEn: null,
    resultado: null,
    bultos: [{ codigo: "CAJA-C1", tipo: "guia", referencia: "222000", leidoEn: null, leidoPor: null }],
  }),
];

const ids = (cambios: Partial<FiltrosEscaneos>) =>
  filtrarEscaneos(LISTA, { texto: "", resultado: "", ...cambios }).map((e) => e.id);

describe("filtrarEscaneos", () => {
  it("sin filtros devuelve todo en el mismo orden", () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ texto: "  " })).toEqual([1, 2, 3]);
  });

  it("busca por hoja y por local", () => {
    expect(ids({ texto: "HDR-7" })).toEqual([2]);
    expect(ids({ texto: "hdr'12" })).toEqual([1]);
    expect(ids({ texto: "cordoba" })).toEqual([1]);
    expect(ids({ texto: "1200" })).toEqual([3]);
  });

  it("busca por usuario, también el que escaneó sin haber iniciado", () => {
    expect(ids({ texto: "perez" })).toEqual([1]);
    expect(ids({ texto: "beto" })).toEqual([2]);
  });

  it("busca por bulto, ajeno, guía y movimiento", () => {
    expect(ids({ texto: "caja-a1" })).toEqual([1]);
    expect(ids({ texto: "interlocal'04214" })).toEqual([2]);
    expect(ids({ texto: "otra-9" })).toEqual([2]);
    expect(ids({ texto: "guia 111902" })).toEqual([1]);
    expect(ids({ texto: "5101" })).toEqual([2]);
  });

  it("filtra por resultado y lo combina con el texto", () => {
    expect(ids({ resultado: "completo" })).toEqual([1]);
    expect(ids({ resultado: "incompleto" })).toEqual([2]);
    expect(ids({ resultado: "abierto" })).toEqual([3]);
    expect(ids({ resultado: "abierto", texto: "arcos" })).toEqual([]);
  });
});

describe("datos del control", () => {
  it("cuenta por resultado", () => {
    expect(resumirEscaneos(LISTA)).toEqual({ controles: 3, completo: 1, incompleto: 1, abierto: 1 });
    expect(resumirEscaneos([])).toEqual({ controles: 0, completo: 0, incompleto: 0, abierto: 0 });
  });

  it("calcula los minutos solo si terminó", () => {
    expect(minutosDe(escaneo())).toBe(12);
    expect(minutosDe(escaneo({ resultado: null, finalizadoEn: null }))).toBeNull();
  });

  it("separa lo no escaneado y lo nombra según el estado", () => {
    const { sinEscanear, escaneados } = separarBultos(LISTA[1]!);
    expect(sinEscanear.map((b) => b.codigo)).toEqual(["interlocal-04214"]);
    expect(escaneados.map((b) => b.codigo)).toEqual(["interlocal-04215"]);
    expect(LISTA.map(textoSinEscanear)).toEqual(["Falta", "Falta", "Pendiente"]);
  });
});

describe("excelEscaneos", () => {
  const [controles, bultos] = excelEscaneos(LISTA);
  const columna = (hoja: typeof controles, titulo: string) => {
    const i = hoja?.filas[0]?.indexOf(titulo) ?? -1;
    return hoja?.filas.slice(1).map((f) => f[i]);
  };

  it("arma una fila por control", () => {
    expect(controles?.nombre).toBe("Controles");
    expect(columna(controles, "Hoja de ruta")).toEqual(["HDR-12", "HDR-7", "HDR-30"]);
    expect(columna(controles, "Fecha de la hoja")?.[0]).toEqual({ fecha: "2026-12-28" });
    expect(columna(controles, "Resultado")).toEqual(["Completo", "Con faltante", "Sin terminar"]);
    expect(columna(controles, "Escaneados")).toEqual([1, 1, 0]);
    expect(columna(controles, "Sin escanear")).toEqual([0, 1, 1]);
    expect(columna(controles, "Ajenos")).toEqual([0, 1, 0]);
    expect(columna(controles, "Minutos")).toEqual([12, 12, null]);
    expect(columna(controles, "Usuario")).toEqual(["Ana Pérez", null, "Carla"]);
  });

  it("arma una fila por bulto y por ajeno", () => {
    expect(bultos?.nombre).toBe("Bultos");
    expect(columna(bultos, "Bulto")).toEqual(["CAJA-A1", "interlocal-04214", "interlocal-04215", "OTRA-9", "CAJA-C1"]);
    expect(columna(bultos, "Resultado")).toEqual(["Escaneado", "Falta", "Escaneado", "Ajeno", "Pendiente"]);
    expect(columna(bultos, "Tipo")).toEqual(["Guía", "Interlocal", "Interlocal", null, "Guía"]);
    expect(columna(bultos, "Hoja de ruta")?.[3]).toBe("HDR-7");
    expect(columna(bultos, "Escaneado")?.[1]).toBe("");
  });

  it("sin controles deja solo los encabezados", () => {
    expect(excelEscaneos([]).map((h) => h.filas.length)).toEqual([1, 1]);
  });
});
