import { describe, expect, it } from "vitest";

import type { Interlocal, Local } from "@/schemas/expedicion/interlocales";

import {
  agregarEtiqueta,
  FILTROS_INTERLOCALES_VACIOS,
  filtrarInterlocales,
  formSiguiente,
  formVacio,
  hayCambios,
  interlocalAForm,
  numeracion,
  validarForm,
  type FormInterlocal,
} from "./formInterlocal";

const CENTRAL: Local = { codigo: "33000", nombre: "CASA CENTRAL" };
const CORDOBA: Local = { codigo: "1112", nombre: "CÓRDOBA SHOPPING" };
const ARCOS: Local = { codigo: "1497", nombre: "DISTRITO ARCOS" };
const LOCALES = [ARCOS, CENTRAL, CORDOBA];

const form = (cambios: Partial<FormInterlocal> = {}): FormInterlocal => ({
  ...formVacio(LOCALES, "2026-12-28"),
  ...cambios,
});

const interlocal = (cambios: Partial<Interlocal> = {}): Interlocal => ({
  id: 1,
  version: 3,
  movimiento: "900",
  remito: "900",
  automatico: true,
  tipo: "productos",
  fecha: "2026-12-20",
  marca: null,
  origen: CENTRAL,
  destino: ARCOS,
  observaciones: null,
  bultos: 1,
  etiquetas: ["interlocal-00010"],
  creadoPor: "Ana",
  creadoEn: "2026-12-20T12:00:00Z",
  ...cambios,
});

const errorAl = (f: FormInterlocal, crudo: string, interlocales: Interlocal[] = []) => {
  const r = agregarEtiqueta(f, crudo, { ultimaEtiqueta: 5000, interlocales });
  return r.ok ? null : r.error;
};

describe("formVacio y formSiguiente", () => {
  it("arranca con origen 33000 y un bulto", () => {
    expect(form()).toMatchObject({ origen: CENTRAL, destino: null, bultos: "1", fecha: "2026-12-28", edicion: null });
    expect(formVacio([ARCOS], "2026-12-28").origen).toBeNull();
  });

  it("después de guardar conserva tipo, fecha, marca y origen", () => {
    const guardado = form({
      tipo: "varios",
      fecha: "2026-12-27",
      marca: "AWADA",
      origen: ARCOS,
      destino: CORDOBA,
      bultos: "4",
      movimiento: "12",
      remito: "13",
      observaciones: "frágil",
      etiquetas: ["interlocal-00001"],
    });
    expect(formSiguiente(guardado)).toEqual(form({ tipo: "varios", fecha: "2026-12-27", marca: "AWADA", origen: ARCOS }));
  });
});

describe("agregarEtiqueta", () => {
  it.each(["interlocal-04214", "INTERLOCAL'04214", "4214", " 04214 "])("acepta %j", (crudo) => {
    const r = agregarEtiqueta(form(), crudo, { ultimaEtiqueta: 5000, interlocales: [] });
    expect(r.ok && r.form.etiquetas).toEqual(["interlocal-04214"]);
  });

  it("rechaza lo que no es una etiqueta y lo que no se imprimió", () => {
    expect(errorAl(form(), "PI_123")).toContain("no es una etiqueta");
    expect(errorAl(form(), "5001")).toContain("todavía no se imprimió");
    expect(errorAl(form(), "5000")).toBeNull();
  });

  it("rechaza repetidas, también contra códigos viejos con otro formato", () => {
    expect(errorAl(form({ bultos: "3", etiquetas: ["interlocal-04214"] }), "4214")).toContain("ya está cargada");
    expect(errorAl(form({ bultos: "3", etiquetas: ["interlocal-77"] }), "00077")).toContain("ya está cargada");
  });

  it("rechaza la de otro movimiento, pero no la del que se edita", () => {
    const otro = interlocal();
    expect(errorAl(form(), "10", [otro])).toContain("movimiento 900");
    expect(errorAl({ ...interlocalAForm(otro), etiquetas: [] }, "10", [otro])).toBeNull();
  });

  it("no pasa de la cantidad de bultos", () => {
    expect(errorAl(form({ bultos: "2", etiquetas: ["interlocal-00001", "interlocal-00002"] }), "3")).toContain("2 bultos");
    expect(errorAl(form({ bultos: "" }), "3")).toContain("cuántos bultos");
  });
});

describe("numeracion", () => {
  it("alta desde Casa Central: el próximo", () => {
    expect(numeracion(form(), 950)).toEqual({ modo: "nuevo", proximo: 950 });
  });

  it("editando uno automático: el suyo", () => {
    expect(numeracion(interlocalAForm(interlocal()), 950)).toEqual({ modo: "conserva", movimiento: "900", remito: "900" });
  });

  it("al salir de automático no queda el número, pero sí lo tipeado", () => {
    const editado = { ...interlocalAForm(interlocal()), origen: CORDOBA };
    expect(numeracion(editado, 950)).toEqual({ modo: "manual" });
    expect(editado.movimiento).toBe("");
    const tipeado = form({ tipo: "control_calidad", movimiento: "77" });
    expect({ ...tipeado, tipo: "productos" as const }.movimiento).toBe("77");
  });
});

describe("validarForm", () => {
  const completo = form({ destino: ARCOS, etiquetas: ["interlocal-00001"] });

  it("automático: no manda lo tipeado y recorta los textos", () => {
    const r = validarForm({ ...completo, movimiento: "77", observaciones: "  frágil " }, 950);
    expect(r).toMatchObject({
      ok: true,
      body: { origen: "33000", destino: "1497", movimiento: null, remito: null, observaciones: "frágil", bultos: 1 },
    });
  });

  it("sin próximo número no deja guardar un automático nuevo, pero sí editar uno que ya tenía", () => {
    expect(validarForm(completo, null)).toMatchObject({ ok: false, errores: { movimiento: expect.any(String) } });
    expect(validarForm(interlocalAForm(interlocal()), null).ok).toBe(true);
  });

  it("manual: pide el movimiento", () => {
    const manual = { ...completo, tipo: "control_calidad" as const };
    expect(validarForm(manual, null)).toMatchObject({ ok: false, errores: { movimiento: expect.any(String) } });
    expect(validarForm({ ...manual, movimiento: "77" }, null)).toMatchObject({ ok: true, body: { movimiento: "77", remito: null } });
  });

  it("marca destino, bultos y etiquetas", () => {
    expect(validarForm(form(), 950)).toMatchObject({ ok: false, errores: { destino: "Elegí el destino." } });
    expect(validarForm({ ...completo, bultos: "" }, 950)).toMatchObject({ ok: false, errores: { bultos: expect.any(String) } });
    expect(validarForm({ ...completo, bultos: "3" }, 950)).toMatchObject({
      ok: false,
      errores: { etiquetas: expect.stringContaining("1 de 3") },
    });
  });
});

describe("interlocalAForm", () => {
  it("conserva los códigos viejos tal cual y no marca cambios", () => {
    const i = interlocal({ automatico: false, movimiento: "A-1", remito: null, etiquetas: ["VIEJA/1"] });
    const f = interlocalAForm(i);
    expect(f).toMatchObject({ movimiento: "A-1", remito: "", etiquetas: ["VIEJA/1"], edicion: { id: 1, version: 3 } });
    expect(hayCambios(f, interlocalAForm(i))).toBe(false);
    expect(hayCambios({ ...f, observaciones: "x" }, interlocalAForm(i))).toBe(true);
  });
});

describe("filtrarInterlocales", () => {
  const LISTA = [
    interlocal({ id: 1, destino: CORDOBA, marca: "AWADA" }),
    interlocal({ id: 2, movimiento: "A-55", remito: "R-81", observaciones: "Percheros", etiquetas: ["interlocal-04214"] }),
  ];
  const ids = (texto: string, marca = "") => filtrarInterlocales(LISTA, { texto, marca }).map((i) => i.id);

  it("sin filtros devuelve todo", () => {
    expect(filtrarInterlocales(LISTA, FILTROS_INTERLOCALES_VACIOS)).toEqual(LISTA);
  });

  it("busca por local, movimiento, remito, etiqueta y observaciones", () => {
    expect(ids("cordoba")).toEqual([1]);
    expect(ids("a-55")).toEqual([2]);
    expect(ids("r-81")).toEqual([2]);
    expect(ids("percheros")).toEqual([2]);
    expect(ids("4214")).toEqual([2]);
    expect(ids("interlocal'04214")).toEqual([2]);
  });

  it("filtra por marca", () => {
    expect(ids("", "AWADA")).toEqual([1]);
    expect(ids("percheros", "AWADA")).toEqual([]);
  });
});
