import { describe, expect, it } from "vitest";

import {
  MAX_ENVIOS_HOJA,
  type Envio,
  type Hoja,
  type InterlocalDespachado,
  type LocalPendiente,
} from "@/schemas/expedicion/hojasRuta";

import {
  armarBody,
  codigoFueraDeLista,
  datosIniciales,
  elegidosDe,
  excelDespachados,
  filtrarDespachados,
  filtrarHojas,
  filtrarLocales,
  marcarEnvios,
  motivoNoImprime,
  opcionesGrupo,
  seleccionInicial,
  separarPorAntiguedad,
  SIN_GRUPO,
} from "./formHoja";

const envio = (cambios: Partial<Envio> = {}): Envio => ({
  tipo: "guia",
  id: 1,
  referencia: "5001",
  origen: "CD",
  detalle: "PROPIO",
  observaciones: null,
  producto: 3,
  insumos: 1,
  sinSeparar: false,
  creadoEn: "2026-12-20T12:00:00Z",
  reciente: true,
  incluido: false,
  ...cambios,
});

const local = (cambios: Partial<LocalPendiente> = {}): LocalPendiente => ({
  codigo: "1112",
  nombre: "CÓRDOBA SHOPPING",
  grupos: ["Lunes"],
  envios: 1,
  bultos: 4,
  ...cambios,
});

const hoja = (cambios: Partial<Hoja> = {}): Hoja => ({
  id: 12,
  version: 2,
  fecha: "2026-12-20",
  local: { codigo: "1112", nombre: "CÓRDOBA SHOPPING" },
  estado: "borrador",
  envios: 1,
  bultos: 4,
  transporte: "Andreani",
  patente: null,
  chofer: null,
  creadaPor: "Ana",
  creadaEn: "2026-12-20T12:00:00Z",
  impresaPor: null,
  impresaEn: null,
  bloqueo: null,
  ...cambios,
});

const despachado = (cambios: Partial<InterlocalDespachado> = {}): InterlocalDespachado => ({
  id: 1,
  movimiento: "900",
  remito: "R-900",
  tipo: "productos",
  fecha: "2026-12-20",
  marca: "CHEEKY",
  origen: { codigo: "33000", nombre: "CASA CENTRAL" },
  destino: { codigo: "1112", nombre: "CÓRDOBA SHOPPING" },
  observaciones: null,
  bultos: 2,
  etiquetas: ["interlocal-00010", "interlocal-00011"],
  creadoPor: "Ana",
  creadoEn: "2026-12-20T12:00:00Z",
  hoja: { id: 12, impresaEn: "2026-12-21T12:00:00Z" },
  ...cambios,
});

const RECIENTE = envio({ id: 1 });
const VIEJO = envio({ id: 2, reciente: false });
const INTERLOCAL = envio({ id: 1, tipo: "interlocal" });

describe("selección", () => {
  it("en un alta tilda los recientes", () => {
    expect([...seleccionInicial([RECIENTE, VIEJO, INTERLOCAL], false)]).toEqual(["guia:1", "interlocal:1"]);
  });

  it("al modificar tilda solo los incluidos, aunque sean viejos", () => {
    const incluidoViejo = envio({ id: 3, reciente: false, incluido: true });
    expect([...seleccionInicial([RECIENTE, incluidoViejo], true)]).toEqual(["guia:3"]);
    expect(separarPorAntiguedad([RECIENTE, VIEJO, incluidoViejo])).toEqual({
      principales: [RECIENTE, incluidoViejo],
      viejos: [VIEJO],
    });
  });

  it("descarta los que dejaron de estar disponibles y no tilda los nuevos", () => {
    const seleccion = seleccionInicial([RECIENTE, INTERLOCAL], false);
    const nuevo = envio({ id: 9 });
    expect(elegidosDe([INTERLOCAL, nuevo], seleccion)).toEqual([INTERLOCAL]);
  });

  it("marca y desmarca sin tocar la selección original", () => {
    const original = seleccionInicial([RECIENTE], false);
    expect([...marcarEnvios(original, [VIEJO], true)]).toEqual(["guia:1", "guia:2"]);
    expect([...marcarEnvios(original, [RECIENTE], false)]).toEqual([]);
    expect([...original]).toEqual(["guia:1"]);
  });
});

describe("motivoNoImprime", () => {
  it("nombra las guías sin separar", () => {
    expect(motivoNoImprime([RECIENTE])).toBeNull();
    expect(motivoNoImprime([envio({ sinSeparar: true })])).toBe(
      "No se puede imprimir: la guía 5001 todavía no tiene separados producto e insumos. Actualizá desde el WMS."
    );
    expect(
      motivoNoImprime([envio({ sinSeparar: true }), envio({ id: 2, referencia: "5002", sinSeparar: true })])
    ).toContain("las guías 5001, 5002 todavía no tienen");
  });
});

describe("armarBody", () => {
  const datos = datosIniciales(null, "2026-12-28");

  it("arma el body y deja en null lo vacío", () => {
    expect(armarBody("1112", { ...datos, chofer: "  Juan " }, [RECIENTE])).toEqual({
      ok: true,
      body: {
        local: "1112",
        fecha: "2026-12-28",
        transporte: null,
        patente: null,
        chofer: "Juan",
        envios: [{ tipo: "guia", id: 1 }],
      },
    });
  });

  it("al modificar parte de los datos de la hoja", () => {
    expect(datosIniciales(hoja(), "2026-12-28")).toEqual({
      fecha: "2026-12-20",
      transporte: "Andreani",
      patente: "",
      chofer: "",
    });
  });

  it("informa un error por campo", () => {
    expect(armarBody("1112", { ...datos, fecha: "" }, [])).toEqual({
      ok: false,
      errores: { fecha: "Falta la fecha.", envios: "Elegí al menos un envío." },
    });
    const muchos = Array.from({ length: MAX_ENVIOS_HOJA + 1 }, (_, i) => envio({ id: i + 1 }));
    const r = armarBody("1112", datos, muchos);
    expect(r.ok ? null : r.errores.envios).toContain(String(MAX_ENVIOS_HOJA));
  });
});

describe("locales", () => {
  const LOCALES = [local(), local({ codigo: "1497", nombre: "DISTRITO ARCOS", grupos: [] })];
  const codigos = (texto: string, grupo = "") => filtrarLocales(LOCALES, { texto, grupo }).map((l) => l.codigo);

  it("filtra por código, nombre sin acentos y grupo", () => {
    expect(codigos("")).toEqual(["1112", "1497"]);
    expect(codigos("cordoba")).toEqual(["1112"]);
    expect(codigos("149")).toEqual(["1497"]);
    expect(codigos("", "Lunes")).toEqual(["1112"]);
    expect(codigos("", SIN_GRUPO)).toEqual(["1497"]);
  });

  it("ofrece los grupos presentes y Sin grupo al final", () => {
    expect(opcionesGrupo(LOCALES).map((o) => o.etiqueta)).toEqual(["Lunes", "Sin grupo"]);
    expect(opcionesGrupo([local()]).map((o) => o.etiqueta)).toEqual(["Lunes"]);
  });

  it("ofrece buscar un código numérico que no está", () => {
    expect(codigoFueraDeLista(LOCALES, " 1017 ")).toBe("1017");
    expect(codigoFueraDeLista(LOCALES, "1112")).toBeNull();
    expect(codigoFueraDeLista(LOCALES, "arcos")).toBeNull();
    expect(codigoFueraDeLista(LOCALES, "")).toBeNull();
  });
});

describe("filtrarHojas", () => {
  const HOJAS = [hoja(), hoja({ id: 7, estado: "impresa", transporte: null, chofer: "Pérez", patente: "AB123CD" })];
  const ids = (texto: string, estado = "") => filtrarHojas(HOJAS, { texto, estado }).map((h) => h.id);

  it("busca por código HDR, también con el guion cambiado por el lector", () => {
    expect(ids("HDR-7")).toEqual([7]);
    expect(ids("hdr'12")).toEqual([12]);
    expect(ids("hdr7")).toEqual([7]);
    expect(ids("hdr")).toEqual([12, 7]);
  });

  it("busca por local, transporte, patente y chofer, y filtra por estado", () => {
    expect(ids("cordoba")).toEqual([12, 7]);
    expect(ids("andreani")).toEqual([12]);
    expect(ids("ab123")).toEqual([7]);
    expect(ids("perez")).toEqual([7]);
    expect(ids("", "impresa")).toEqual([7]);
  });
});

describe("histórico despachados", () => {
  const LISTA = [
    despachado(),
    despachado({ id: 2, movimiento: "901", remito: null, marca: null, tipo: "varios", etiquetas: [], hoja: null }),
  ];
  const ids = (cambios: Partial<Parameters<typeof filtrarDespachados>[1]>) =>
    filtrarDespachados(LISTA, { texto: "", marca: "", tipo: "", ...cambios }).map((i) => i.id);

  it("filtra por texto, etiqueta, hoja, marca y tipo", () => {
    expect(ids({})).toEqual([1, 2]);
    expect(ids({ texto: "901" })).toEqual([2]);
    expect(ids({ texto: "interlocal'00011" })).toEqual([1]);
    expect(ids({ texto: "HDR-12" })).toEqual([1]);
    expect(ids({ marca: "CHEEKY" })).toEqual([1]);
    expect(ids({ tipo: "varios" })).toEqual([2]);
  });

  it("arma el Excel con encabezado y una fila por interlocal", () => {
    const [excel] = excelDespachados(LISTA);
    expect(excel?.filas).toHaveLength(3);
    const columna = (titulo: string) => excel?.filas[0]?.indexOf(titulo) ?? -1;
    expect(excel?.filas[1]?.[columna("Fecha")]).toEqual({ fecha: "2026-12-20" });
    expect(excel?.filas[1]?.[columna("Hoja de ruta")]).toBe("HDR-12");
    expect(excel?.filas[1]?.[columna("Bultos")]).toBe(2);
    expect(excel?.filas[2]?.[columna("Hoja de ruta")]).toBeNull();
    expect(excel?.filas[2]?.[columna("Salió")]).toBe("");
  });
});
