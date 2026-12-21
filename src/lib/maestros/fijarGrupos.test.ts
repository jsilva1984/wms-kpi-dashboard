import { describe, expect, it } from "vitest";

import { agruparPorCliente, FijarGruposClientesInputSchema } from "@/schemas/maestros/maestros";

describe("agruparPorCliente", () => {
  it("junta los grupos de cada cliente sin repetir", () => {
    expect(
      agruparPorCliente([
        { grupo: "Martes Propios", codigo_cliente: "1005" },
        { grupo: "Jueves Propios", codigo_cliente: "1005" },
        { grupo: "Martes Propios", codigo_cliente: "1005" },
        { grupo: "Lunes Propios", codigo_cliente: "2227" },
      ])
    ).toEqual([
      { codigo_cliente: "1005", grupos: ["Martes Propios", "Jueves Propios"] },
      { codigo_cliente: "2227", grupos: ["Lunes Propios"] },
    ]);
  });
});

describe("FijarGruposClientesInputSchema", () => {
  it("acepta grupos vacíos (saca al cliente de todos) y quita duplicados", () => {
    const r = FijarGruposClientesInputSchema.parse({
      clientes: [
        { codigo_cliente: " 1005 ", grupos: [] },
        { codigo_cliente: "2227", grupos: ["Lunes Propios", " Lunes Propios "] },
      ],
    });
    expect(r.clientes).toEqual([
      { codigo_cliente: "1005", grupos: [] },
      { codigo_cliente: "2227", grupos: ["Lunes Propios"] },
    ]);
  });

  it("rechaza códigos repetidos, vacíos o lista vacía", () => {
    expect(
      FijarGruposClientesInputSchema.safeParse({
        clientes: [
          { codigo_cliente: "1005", grupos: ["A"] },
          { codigo_cliente: "1005", grupos: ["B"] },
        ],
      }).success
    ).toBe(false);
    expect(FijarGruposClientesInputSchema.safeParse({ clientes: [{ codigo_cliente: " ", grupos: [] }] }).success).toBe(
      false
    );
    expect(FijarGruposClientesInputSchema.safeParse({ clientes: [] }).success).toBe(false);
  });
});
