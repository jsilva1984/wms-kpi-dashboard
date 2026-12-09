import { describe, expect, it } from "vitest";

import { aCsvPedidosEcom } from "@/lib/ecom/porPedidos";
import type { FilaPorPedidoEcom } from "@/schemas/ecom/ecom";

const A = "11111111-1111-4111-8111-111111111111";

function fila(p: Partial<FilaPorPedidoEcom> = {}): FilaPorPedidoEcom {
  return {
    pedido: "500",
    nombrePedido: null,
    marcaId: A,
    canal: "MELI",
    sector: "SIN SECTOR",
    fecha: "2026-12-07",
    uni: 0,
    pick: 0,
    sep: 0,
    ...p,
  };
}

describe("aCsvPedidosEcom", () => {
  const marcas = new Map([[A, "Marca A"]]);
  const csv = aCsvPedidosEcom(
    [fila({ sector: 'Sec; "X"', fecha: null, uni: 3, pick: 1, sep: 0 })],
    marcas,
  );
  const [encabezado, linea, resto] = csv.slice(1).split("\r\n");

  it("empieza con BOM UTF-8, usa ; y termina en CRLF", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(resto).toBe("");
    expect(encabezado).toBe(
      "N° Pedido;Marca;Canal;Sector;Fecha;Unidades;Pickeadas;Separadas;" +
        "Pend. Pick;Pend. Sep;Efic Pick %;Efic Sep %",
    );
  });

  it("nombre de marca, comillas cuando hace falta, SIN FECHA y decimales con coma (1 decimal)", () => {
    expect(linea).toBe('500;Marca A;MELI;"Sec; ""X""";SIN FECHA;3;1;0;2;3;33,3;0,0');
  });

  it("pedido completo: pendientes 0 y eficiencias 100,0", () => {
    const r = aCsvPedidosEcom([fila({ canal: "INTRALOG", uni: 2, pick: 2, sep: 2 })], marcas);
    expect(r.slice(1).split("\r\n")[1]).toBe(
      "500;Marca A;INTRALOG;SIN SECTOR;2026-12-07;2;2;2;0;0;100,0;100,0",
    );
  });

  it("marca desconocida → id; pedido que empieza con = o - se neutraliza", () => {
    const r = aCsvPedidosEcom(
      [fila({ pedido: "=HYPERLINK()", marcaId: "otra" }), fila({ pedido: "-5" })],
      new Map(),
    );
    const [, l1, l2] = r.slice(1).split("\r\n");
    expect(l1.split(";")[0]).toBe("'=HYPERLINK()");
    expect(l1.split(";")[1]).toBe("otra");
    expect(l2.split(";")[0]).toBe("'-5");
  });

  it("sin filas: solo encabezado", () => {
    expect(aCsvPedidosEcom([], marcas).slice(1).split("\r\n").filter(Boolean)).toHaveLength(1);
  });
});
