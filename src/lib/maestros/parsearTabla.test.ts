import { describe, expect, it } from "vitest";
import {
  ALIAS_CLIENTES,
  ALIAS_GRUPOS,
  mapearAlias,
  normalizarEncabezado,
  parsearTabla,
} from "@/lib/maestros/parsearTabla";

describe("normalizarEncabezado", () => {
  it("saca acentos, pasa a minúsculas y reemplaza corridas no alfanuméricas", () => {
    expect(normalizarEncabezado("Código Tienda")).toBe("codigo_tienda");
    expect(normalizarEncabezado("  Razón  Social (WMS) ")).toBe("razon_social_wms");
    expect(normalizarEncabezado("N° Doc.")).toBe("n_doc");
    expect(normalizarEncabezado("__Canal__")).toBe("canal");
  });
});

describe("parsearTabla", () => {
  it("CSV con comas y comillas (separadores y comillas escapadas adentro)", () => {
    const t = parsearTabla(
      'codigo,nombre,canal\n001,"Tienda Centro, Local 2",Propios\n002,"La ""Esquina""",Franquicias\n'
    );
    expect(t.encabezados).toEqual(["codigo", "nombre", "canal"]);
    expect(t.filas).toEqual([
      { codigo: "001", nombre: "Tienda Centro, Local 2", canal: "Propios" },
      { codigo: "002", nombre: 'La "Esquina"', canal: "Franquicias" },
    ]);
  });

  it("detecta ';' cuando aparece más que ','", () => {
    const t = parsearTabla("codigo;nombre;canal\r\n10;Pérez, Juan;Mayorista\r\n");
    expect(t.filas).toEqual([{ codigo: "10", nombre: "Pérez, Juan", canal: "Mayorista" }]);
  });

  it("pegado desde Excel con tabs", () => {
    const t = parsearTabla("Grupo\tCódigo Cliente\nLunes Propios\t0045\nLunes Propios\t0046");
    expect(t.encabezados).toEqual(["grupo", "codigo_cliente"]);
    expect(t.filas).toEqual([
      { grupo: "Lunes Propios", codigo_cliente: "0045" },
      { grupo: "Lunes Propios", codigo_cliente: "0046" },
    ]);
  });

  it("quita el BOM e ignora líneas vacías", () => {
    const t = parsearTabla("﻿codigo,nombre\r\n\r\n1,A\r\n,\r\n\r\n2,B\r\n");
    expect(t.encabezados).toEqual(["codigo", "nombre"]);
    expect(t.filas).toEqual([
      { codigo: "1", nombre: "A" },
      { codigo: "2", nombre: "B" },
    ]);
  });

  it("normaliza encabezados con acentos", () => {
    const t = parsearTabla("Código Tienda;Razón Social;Canal\n1;X;Y");
    expect(t.encabezados).toEqual(["codigo_tienda", "razon_social", "canal"]);
  });

  it("conserva ceros a la izquierda y aplica trim; celdas faltantes → ''", () => {
    const t = parsearTabla("codigo,nombre,canal\n 00123 , Tienda ,\n00007,Otra");
    expect(t.filas).toEqual([
      { codigo: "00123", nombre: "Tienda", canal: "" },
      { codigo: "00007", nombre: "Otra", canal: "" },
    ]);
  });

  it("texto vacío", () => {
    expect(parsearTabla("")).toEqual({ encabezados: [], filas: [] });
    expect(parsearTabla("\n\n")).toEqual({ encabezados: [], filas: [] });
  });
});

describe("mapearAlias", () => {
  it("clientes: acepta encabezados alternativos", () => {
    const { filas } = parsearTabla("Cod Tienda;Razón Social;Canal\n00123;Tienda Uno;Propios");
    const fila = filas[0];
    expect(fila).toBeDefined();
    const m = mapearAlias(fila ?? {}, ALIAS_CLIENTES);
    expect(m.codigo).toBe("00123");
    expect(m.nombre).toBe("Tienda Uno");
    expect(m.canal).toBe("Propios");
    expect(m.provincia).toBe("");
  });

  it("grupos: 'tienda' sirve como código de cliente", () => {
    const m = mapearAlias({ nombre_grupo: "Franquicias 1", tienda: "0099" }, ALIAS_GRUPOS);
    expect(m).toEqual({ grupo: "Franquicias 1", codigo_cliente: "0099" });
  });

  it("toma el primer alias con valor no vacío", () => {
    const m = mapearAlias({ codigo: "", codigo_tienda: "55" }, { codigo: ["codigo", "codigo_tienda"] });
    expect(m.codigo).toBe("55");
  });
});
