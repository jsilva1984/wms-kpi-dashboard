import { describe, expect, it } from "vitest";

import {
  agregar,
  armarFilasCarga,
  diaHabilAnterior,
  diasDelRango,
  partirRango,
  rangoActualizar,
  type FilaWmsProductividad,
} from "@/lib/produccion/calcular";
import { MARCA_WMS_SIN_MARCA } from "@/schemas/produccion/produccion";

const fila = (
  usuario: string,
  tipo: string,
  cantidad: number,
  fecha = "2026-12-07",
): FilaWmsProductividad => ({ fecha, usuario, tipo_proceso: tipo, cantidad });

describe("agregar", () => {
  it("suma por (fecha, usuario, tipo_proceso)", () => {
    const r = agregar([
      fila("ANA PEREZ", "GUARDADO", 10),
      fila("ANA PEREZ", "GUARDADO", 5),
      fila("ANA PEREZ", "PICKING ECOM", 3),
      fila("ANA PEREZ", "GUARDADO", 7, "2026-12-08"),
      fila("JUAN GOMEZ", "GUARDADO", 2),
    ]);
    expect(r).toEqual([
      fila("ANA PEREZ", "GUARDADO", 15),
      fila("ANA PEREZ", "PICKING ECOM", 3),
      fila("ANA PEREZ", "GUARDADO", 7, "2026-12-08"),
      fila("JUAN GOMEZ", "GUARDADO", 2),
    ]);
  });

  it("no muta las filas de entrada", () => {
    const entrada = [fila("ANA", "GUARDADO", 1), fila("ANA", "GUARDADO", 2)];
    agregar(entrada);
    expect(entrada[0]?.cantidad).toBe(1);
  });
});

describe("armarFilasCarga", () => {
  it("Sin marca = total − Σ marcas cuando es > 0", () => {
    const total = [fila("ANA", "GUARDADO", 100), fila("ANA", "PICKING ECOM", 20)];
    const porMarca = new Map<string, FilaWmsProductividad[]>([
      ["AWADA", [fila("ANA", "GUARDADO", 60)]],
      ["CHEEKY", [fila("ANA", "GUARDADO", 30), fila("ANA", "PICKING ECOM", 20)]],
    ]);
    const r = armarFilasCarga(total, porMarca);
    expect(r).toEqual([
      { ...fila("ANA", "GUARDADO", 60), marca_wms: "AWADA" },
      { ...fila("ANA", "GUARDADO", 30), marca_wms: "CHEEKY" },
      { ...fila("ANA", "PICKING ECOM", 20), marca_wms: "CHEEKY" },
      { ...fila("ANA", "GUARDADO", 10), marca_wms: MARCA_WMS_SIN_MARCA },
    ]);
  });

  it("diferencia 0: no agrega Sin marca", () => {
    const total = [fila("ANA", "GUARDADO", 50)];
    const porMarca = new Map([["AWADA", [fila("ANA", "GUARDADO", 50)]]]);
    const r = armarFilasCarga(total, porMarca);
    expect(r.filter((f) => f.marca_wms === MARCA_WMS_SIN_MARCA)).toEqual([]);
  });

  it("diferencia negativa: se ignora", () => {
    const total = [fila("ANA", "GUARDADO", 40)];
    const porMarca = new Map([["AWADA", [fila("ANA", "GUARDADO", 45)]]]);
    const r = armarFilasCarga(total, porMarca);
    expect(r).toEqual([{ ...fila("ANA", "GUARDADO", 45), marca_wms: "AWADA" }]);
  });

  it("clave solo en el total: todo va a Sin marca", () => {
    const total = [fila("JUAN", "CARGA INICIAL", 8)];
    const r = armarFilasCarga(total, new Map());
    expect(r).toEqual([{ ...fila("JUAN", "CARGA INICIAL", 8), marca_wms: MARCA_WMS_SIN_MARCA }]);
  });

  it("agrega filas repetidas del total y de cada marca antes de restar", () => {
    const total = [fila("ANA", "GUARDADO", 30), fila("ANA", "GUARDADO", 30)];
    const porMarca = new Map([["AWADA", [fila("ANA", "GUARDADO", 20), fila("ANA", "GUARDADO", 10)]]]);
    const r = armarFilasCarga(total, porMarca);
    expect(r).toEqual([
      { ...fila("ANA", "GUARDADO", 30), marca_wms: "AWADA" },
      { ...fila("ANA", "GUARDADO", 30), marca_wms: MARCA_WMS_SIN_MARCA },
    ]);
  });
});

describe("diaHabilAnterior / rangoActualizar", () => {
  it("lunes → viernes anterior", () => {
    expect(diaHabilAnterior("2026-12-07")).toBe("2026-12-04");
  });
  it("martes → lunes", () => {
    expect(diaHabilAnterior("2026-12-08")).toBe("2026-12-07");
  });
  it("domingo y sábado → viernes", () => {
    expect(diaHabilAnterior("2026-12-06")).toBe("2026-12-04");
    expect(diaHabilAnterior("2026-12-05")).toBe("2026-12-04");
  });
  it("cruza de mes y de año", () => {
    expect(diaHabilAnterior("2027-01-04")).toBe("2027-01-01");
  });
  it("rangoActualizar = día hábil anterior .. hoy", () => {
    expect(rangoActualizar("2026-12-07")).toEqual({ desde: "2026-12-04", hasta: "2026-12-07" });
  });
});

describe("partirRango / diasDelRango", () => {
  it("31 días en tramos de 7", () => {
    const tramos = partirRango("2026-12-01", "2026-12-31", 7);
    expect(tramos).toEqual([
      { desde: "2026-12-01", hasta: "2026-12-07" },
      { desde: "2026-12-08", hasta: "2026-12-14" },
      { desde: "2026-12-15", hasta: "2026-12-21" },
      { desde: "2026-12-22", hasta: "2026-12-28" },
      { desde: "2026-12-29", hasta: "2026-12-31" },
    ]);
    expect(tramos.every((t) => diasDelRango(t.desde, t.hasta) <= 7)).toBe(true);
  });
  it("un solo día y rango invertido", () => {
    expect(partirRango("2026-12-09", "2026-12-09", 7)).toEqual([
      { desde: "2026-12-09", hasta: "2026-12-09" },
    ]);
    expect(partirRango("2026-12-10", "2026-12-09", 7)).toEqual([]);
  });
  it("diasDelRango incluye ambos extremos", () => {
    expect(diasDelRango("2026-12-01", "2026-12-07")).toBe(7);
    expect(diasDelRango("2026-12-09", "2026-12-09")).toBe(1);
  });
});
