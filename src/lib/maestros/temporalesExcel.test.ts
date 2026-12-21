import { describe, expect, it } from "vitest";

import { archivoTemporal, estadoFilaTemporal, hojasTemporal } from "@/lib/maestros/temporalesExcel";

const base = [
  { codigoCliente: "1005", clienteNombre: "San Justo", grupos: ["Lunes Propios"] },
  { codigoCliente: "1198", clienteNombre: "Quilmes", grupos: ["Martes Propios"] },
  { codigoCliente: "77", clienteNombre: "Doble", grupos: ["Franquicias 1", "Internos"] },
];
const grupos = ["Lunes Propios", "Martes Propios", "Franquicias 1", "Internos"];

describe("estadoFilaTemporal", () => {
  const ex = new Set(grupos);
  it("sin cambio si es el mismo grupo base único", () => {
    expect(estadoFilaTemporal({ codigoCliente: "1005", grupo: " Lunes Propios " }, base[0], ex)).toBe("Sin cambio");
  });
  it("grupo nuevo / cambia / no está en el maestro", () => {
    expect(estadoFilaTemporal({ codigoCliente: "1005", grupo: "Lunes 29 Especial" }, base[0], ex)).toBe("Grupo nuevo");
    expect(estadoFilaTemporal({ codigoCliente: "1005", grupo: "Martes Propios" }, base[0], ex)).toBe("Cambia");
    expect(estadoFilaTemporal({ codigoCliente: "9", grupo: "Internos" }, undefined, ex)).toBe("No está en el maestro");
  });
  it("varios grupos base nunca es 'sin cambio'", () => {
    expect(estadoFilaTemporal({ codigoCliente: "77", grupo: "Internos" }, base[2], ex)).toBe("Cambia");
  });
});

describe("hojasTemporal", () => {
  const hojas = hojasTemporal({
    nombre: "Feriados",
    hasta: "2027-01-02",
    miembros: [
      { codigoCliente: "1198", grupo: "Lunes 29 Especial" },
      { codigoCliente: "1005", grupo: "Lunes Propios" },
      { codigoCliente: "77", grupo: "Internos" },
    ],
    base,
    grupos,
  });

  it("detalle ordenado por código, con grupo base y estado", () => {
    const [clientes] = hojas;
    expect(clientes?.filas).toEqual([
      ["Código cliente", "Cliente", "Grupo base", "Grupo temporal", "Estado"],
      [77, "Doble", "Franquicias 1 / Internos", "Internos", "Cambia"],
      [1005, "San Justo", "Lunes Propios", "Lunes Propios", "Sin cambio"],
      [1198, "Quilmes", "Martes Propios", "Lunes 29 Especial", "Grupo nuevo"],
    ]);
  });

  it("resumen por grupo temporal", () => {
    const resumen = hojas[1]?.filas ?? [];
    expect(resumen.slice(0, 4)).toEqual([
      ["Grupo temporal", "Clientes", "Cambian de grupo", "Grupo nuevo"],
      ["Internos", 1, 1, "No"],
      ["Lunes 29 Especial", 1, 1, "Sí"],
      ["Lunes Propios", 1, 0, "No"],
    ]);
    expect(resumen.at(-1)).toEqual(["Se desactiva solo el", { fecha: "2027-01-02" }]);
  });
});

describe("archivoTemporal", () => {
  it("limpia acentos y símbolos", () => {
    expect(archivoTemporal("Feriados Navidad / Año Nuevo")).toBe("grupo_temporal_Feriados_Navidad_Ano_Nuevo.xlsx");
    expect(archivoTemporal("  ")).toBe("grupo_temporal_sin_nombre.xlsx");
  });
});
