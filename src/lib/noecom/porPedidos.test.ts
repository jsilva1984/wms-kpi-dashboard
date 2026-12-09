import { describe, expect, it } from "vitest";

import {
  aCsvPedidos,
  consolidarPorPedido,
  filtro100,
  type PedidoConsolidado,
} from "@/lib/noecom/porPedidos";
import type { FilaPorPedido } from "@/schemas/noecom/noecom";

const A = "11111111-1111-4111-8111-111111111111";

function fila(p: Partial<FilaPorPedido> & Pick<FilaPorPedido, "pedido" | "grupo">): FilaPorPedido {
  return {
    nombrePedido: null,
    codigoTienda: "T1",
    cliente: "Cliente 1",
    grupoCliente: "Lunes Propios",
    tipoPedido: "STD",
    marcaId: A,
    canal: "MAYORISTA",
    fecha: "2026-12-07",
    uni: 0,
    pick: 0,
    sep: 0,
    ...p,
  };
}

const filas: FilaPorPedido[] = [
  fila({ pedido: "100", grupo: "REMERAS", uni: 10, pick: 10, sep: 5 }),
  fila({ pedido: "100", grupo: "PANTALONES", uni: 6, pick: 6, sep: 6 }),
  fila({ pedido: "200", grupo: "REMERAS", uni: 4, pick: 1, sep: 0, codigoTienda: "T2" }),
];

describe("consolidarPorPedido", () => {
  it("sin grupo elegido: una fila por pedido con todas sus porciones sumadas", () => {
    const r = consolidarPorPedido(filas);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ pedido: "100", uni: 16, pick: 16, sep: 11 });
    expect(r[1]).toMatchObject({ pedido: "200", uni: 4, pick: 1, sep: 0, codigoTienda: "T2" });
    expect(r[0]).not.toHaveProperty("grupo");
  });

  it("con grupo elegido: solo esa porción; los pedidos sin ese grupo desaparecen", () => {
    expect(consolidarPorPedido(filas, "PANTALONES")).toEqual([
      expect.objectContaining({ pedido: "100", uni: 6, pick: 6, sep: 6 }),
    ]);
  });

  it("toma los campos a nivel pedido de la primera fila y no muta la entrada", () => {
    const entrada = [
      fila({ pedido: "300", grupo: "A", uni: 1, cliente: "Primero" }),
      fila({ pedido: "300", grupo: "B", uni: 2, cliente: "Segundo" }),
    ];
    const r = consolidarPorPedido(entrada);
    expect(r[0]).toMatchObject({ cliente: "Primero", uni: 3 });
    expect(entrada[0].uni).toBe(1);
  });
});

describe("filtro100", () => {
  it("deja solo los pedidos con pendientes de pick y de sep en 0", () => {
    const r = filtro100(consolidarPorPedido(filas, "PANTALONES").concat(consolidarPorPedido(filas)));
    expect(r.map((p) => [p.pedido, p.uni])).toEqual([["100", 6]]);
  });

  it("compara pendientes, no el porcentaje redondeado (99,95% no es 100%)", () => {
    expect(filtro100([{ uni: 2000, pick: 1999, sep: 2000 }])).toEqual([]);
  });
});

describe("aCsvPedidos", () => {
  const marcas = new Map([[A, "Marca A"]]);
  const pedidos: PedidoConsolidado[] = [
    {
      pedido: "200",
      nombrePedido: null,
      codigoTienda: "T2",
      cliente: 'Perez; "Juan"',
      grupoCliente: null,
      tipoPedido: "STD",
      marcaId: A,
      canal: "MAYORISTA",
      fecha: null,
      uni: 3,
      pick: 1,
      sep: 0,
    },
  ];
  const csv = aCsvPedidos(pedidos, marcas);
  const [encabezado, linea] = csv.slice(1).split("\r\n");

  it("empieza con BOM UTF-8 y usa ; como separador", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(encabezado).toBe(
      "Código Tienda;Cliente;Grupo de Clientes;N° Pedido;Marca;Canal;Fecha;Unidades;Pickeadas;" +
        "Separadas;Pend. Pick;Pend. Sep;Efic Pick %;Efic Sep %",
    );
  });

  it("'Clientes' si el grupo es null, comillas cuando hace falta y decimales con coma (1 decimal)", () => {
    expect(linea).toBe(
      'T2;"Perez; ""Juan""";Clientes;200;Marca A;MAYORISTA;SIN FECHA;3;1;0;2;3;33,3;0,0',
    );
  });

  it("marca desconocida → id; texto que empieza con = se neutraliza", () => {
    const r = aCsvPedidos([{ ...pedidos[0], cliente: "=HYPERLINK()", marcaId: "otra" }], new Map());
    const fila1 = r.slice(1).split("\r\n")[1];
    expect(fila1.split(";")[1]).toBe("'=HYPERLINK()");
    expect(fila1.split(";")[4]).toBe("otra");
  });

  it("sin filas: solo encabezado", () => {
    expect(aCsvPedidos([], marcas).slice(1).split("\r\n").filter(Boolean)).toHaveLength(1);
  });
});
