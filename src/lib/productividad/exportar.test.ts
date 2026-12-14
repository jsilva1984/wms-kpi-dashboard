import { describe, expect, it } from "vitest";

import golden from "@/lib/productividad/__fixtures__/golden-core.json";
import { leerLibroXlsx } from "@/lib/maestros/leerXlsx";
import { aFiltrosCore, construirDominio, filtrosIniciales, separarImposibles } from "@/lib/productividad/analisis";
import { buildBase, group, horasPorDia, prod, selectObs, type FilaCore } from "@/lib/productividad/core";
import { columna, escribirXlsx } from "@/lib/productividad/escribirXlsx";
import { construirHojas, nombreArchivo } from "@/lib/productividad/exportar";
import { AGRUPACIONES_DEFAULT, HORARIO_DEFAULT } from "@/schemas/productividad/productividad";
import type { Articulo } from "@/schemas/productividad/base";

const aBuffer = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe("escribirXlsx", () => {
  it("columnas estilo Excel", () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(columna)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("se lee de vuelta con el lector del proyecto (varias hojas, texto, números, fechas y caracteres especiales)", async () => {
    const bytes = await escribirXlsx([
      { nombre: "Uno", filas: [["Nombre", "Unidades", "Fecha"], ["Ana & <Gómez>", 120, { fecha: "2026-10-06" }], ["Sin nada", null, ""]], autofiltro: true },
      { nombre: "Dos: con/raros*", filas: [["x"], [3.5]] },
    ]);
    expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]); // "PK"
    const libro = await leerLibroXlsx(aBuffer(bytes));
    expect(libro.map((h) => h.nombre)).toEqual(["Uno", "Dos  con raros"]);
    expect(libro[0]?.filas[1]).toEqual(["Ana & <Gómez>", "120", "46301"]); // serial de Excel del 06/10/2026
    expect(libro[1]?.filas[1]).toEqual(["3.5"]);
  });
});

describe("construirHojas", () => {
  const ART: Record<string, Articulo> = { Ropa: "ROPA", Shoes: "SHOES", Materiales: "MATERIALES" };
  const filas: FilaCore[] = (golden.rows as [string, string, string, string, string, number][]).map(
    ([n, d, m, p, a, u]) => ({ n, d, m, p, a: ART[a] ?? "ROPA", u }),
  );
  const { validas, excluidas } = separarImposibles(filas);
  const { base, names } = buildBase(validas, AGRUPACIONES_DEFAULT);
  const dom = construirDominio(base, names);
  const filtros = filtrosIniciales(dom);
  const horas = horasPorDia(HORARIO_DEFAULT.days, HORARIO_DEFAULT.pausa);
  const sel = selectObs(base, aFiltrosCore(filtros, horas));
  const hojas = construirHojas({
    base, names, sel, filtros, horas, excluidas,
    config: { horario: HORARIO_DEFAULT, agrupaciones: AGRUPACIONES_DEFAULT },
    generado: new Date(Date.UTC(2026, 11, 14)),
  });

  it("arma las 5 hojas del reporte con la base completa", () => {
    expect(hojas.map((h) => h.nombre)).toEqual(["Base corregida", "Resumen procesos", "Mensual", "Operarios", "Filtros"]);
    expect(hojas[0]?.filas).toHaveLength(base.length + 1);
    const incluidas = hojas[0]?.filas.filter((f) => f[17] === "Sí").length;
    expect(incluidas).toBe(sel.obs.length);
    expect(nombreArchivo(filtros)).toBe(`productividad_analisis_${dom.dmin}_${dom.dmax}.xlsx`);
  });

  it("la hoja Resumen tiene los mismos números que el motor", () => {
    const gP = group(sel.obs, (o) => o.b.p);
    for (const fila of hojas[1]?.filas.slice(1) ?? []) {
      const a = gP.get(String(fila[0]));
      expect(a).toBeDefined();
      expect(fila[7]).toBe(a?.tot);
      expect(fila[11]).toBe(Math.ceil((prod(a, "tot") ?? 0) - 1e-9));
    }
  });

  it("el libro completo se genera y se vuelve a leer", async () => {
    const libro = await leerLibroXlsx(aBuffer(await escribirXlsx(hojas)));
    expect(libro[0]?.filas.length).toBe(base.length + 1);
    expect(libro[4]?.filas[1]?.[0]).toBe("Período");
  });
});
