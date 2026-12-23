import { describe, expect, it } from "vitest";

import {
  aFilaCliente,
  aFilaPropio,
  clientePendiente,
  codigoCliente,
  fechaDesde,
  marcaDeContenido,
  marcasDeContenedoresCsv,
  masterPrincipal,
  normalizarNumero,
  propioPendiente,
} from "@/lib/despacho/mapear";

// Datos sintéticos con la forma real de las respuestas del WMS (2026-12-14).

describe("normalizarNumero", () => {
  it("saca tags HTML, espacios y pasa a mayúsculas", () => {
    expect(normalizarNumero("<span >ci1409323</span>")).toBe("CI1409323");
    expect(normalizarNumero("  DP1596557 ")).toBe("DP1596557");
    expect(normalizarNumero(null)).toBe("");
  });
});

describe("codigoCliente", () => {
  it("toma los dígitos iniciales antes del guión", () => {
    expect(codigoCliente("250150 - MUNIZ HENRIQUEZ (CHK V. REGINA)")).toBe("250150");
    expect(codigoCliente("1646 - TUCUMAN HIPER LIBERTAD")).toBe("1646");
  });
  it("si el texto no trae código usa el del WMS; si tampoco, null", () => {
    expect(codigoCliente("TIENDA SIN CODIGO", "300103")).toBe("300103");
    expect(codigoCliente(null, null)).toBeNull();
    expect(codigoCliente("39960 DEPOSITO SHOWROOM", "")).toBeNull();
  });
});

describe("fechaDesde", () => {
  it("resta dos años", () => {
    expect(fechaDesde("2026-12-15")).toBe("2024-12-15");
  });
});

describe("marcasDeContenedoresCsv", () => {
  const csv =
    "Numero; Tipo; Unidades; Cliente; Marca; Tienda; Temporada\n" +
    "CI121703; CI; 50.0; NEW KIDS S.R.L.   ; CHEEKY; ; \n" +
    'ci200001; CI; 10.0; "X; Y"; cqqtq | ORDEN 2233; ; INV\n' +
    "CI300001; CI; 5.0; Z; ; ; \n";

  it("mapea número normalizado → marca, sin sufijo después de |", () => {
    const m = marcasDeContenedoresCsv(csv);
    expect(m.get("CI121703")).toBe("CHEEKY");
    expect(m.get("CI200001")).toBe("CQQTQ");
    expect(m.has("CI300001")).toBe(false);
  });

  it("falla si no están las columnas Numero y Marca", () => {
    expect(() => marcasDeContenedoresCsv("Numero; Tipo\nCI1; CI\n")).toThrow(/Marca/);
  });
});

describe("marcaDeContenido", () => {
  const linea = (tracking_number_colecta: string | null, unidades = 1) => ({ tracking_number_colecta, unidades });
  it("sale del seller del pedido que lleva la caja", () => {
    expect(marcaDeContenido([linea("B2B-2-2803-WMS0000256135-1", 400)])).toBe("CQQTQ");
    expect(marcaDeContenido([linea("REP-1-55-256268-3")])).toBe("CHEEKY");
    expect(marcaDeContenido([linea("B2B-4-10-PEN0000003021-1")])).toBe("AWADA");
  });
  it("si mezcla marcas, la de más unidades", () => {
    expect(marcaDeContenido([linea("REP-1-5-1-1", 2), linea("REP-2-5-2-1", 3), linea("REP-2-5-2-2", 1)])).toBe("CQQTQ");
  });
  it("null sin pedido, vacía o con un seller desconocido", () => {
    expect(marcaDeContenido([])).toBeNull();
    expect(marcaDeContenido([linea(null), linea("ECOM")])).toBeNull();
    expect(marcaDeContenido([linea("REP-99-5-1-1")])).toBeNull();
  });
});

describe("masterPrincipal", () => {
  it("el master con más unidades, sumando sus talles", () => {
    const l = (sku: string | null, unidades: number) => ({ sku, unidades });
    expect(masterPrincipal([l("V2610761%4022", 3), l("S2700211%70S", 2), l("S2700211%70M", 2)])).toBe("S2700211");
    expect(masterPrincipal([l(null, 5)])).toBeNull();
    expect(masterPrincipal([])).toBeNull();
  });
});

describe("filas del WMS", () => {
  const marcas = new Map([["CI1598315", "CHEEKY"]]);

  it("Bandeja comercial → despacho_clientes", () => {
    const f = aFilaCliente(
      {
        numero: "DP1596557",
        pedido: "WMS000109726",
        cantidad_cajas: 1,
        unidades: 2,
        tipo: "DP",
        fecha: "2026-12-04T14:38:49.000+00:00",
        estadoValor: "PA_FINISHING_C",
        clienteNombre: "300103 - RODRIGUEZ LUCIA                ",
        clienteCodigo: "300103",
        remito: null,
        ubicacionCodigo: "SP",
        pedido_repo: "PEN0000003401",
        estado_repo: "OD_TERMINADO",
        fecha_envio_gaci: "2026-12-07T11:05:58.000+00:00",
      },
      marcas,
    );
    expect(f).toMatchObject({
      numero: "DP1596557",
      pedido_gaci: "WMS000109726",
      unidades: 2,
      cliente_wms: "300103 - RODRIGUEZ LUCIA",
      codigo_cliente: "300103",
      ubicacion: "SP",
      marca_wms: null,
      remito: null,
    });
    expect(f && clientePendiente(f)).toBe(true);
  });

  it("Pre despacho → despacho_propios con marca del contenedor", () => {
    const f = aFilaPropio(
      {
        numero: "CI1598315",
        unidades: "12",
        tipo: "CI",
        curva: "R",
        clienteNombre: "1200 - LINIERS PLAZA SHOPPING-CHEEK S.A.",
        remito: "R-0001-00012345",
        nombre_sector: "PLAYA",
      },
      marcas,
    );
    expect(f).toMatchObject({ numero: "CI1598315", unidades: 12, marca_wms: "CHEEKY", codigo_cliente: "1200", ubicacion: "PLAYA" });
    expect(f && propioPendiente(f)).toBe(false);
  });

  it("descarta filas sin número y tolera unidades nulas", () => {
    expect(aFilaPropio({ numero: "  " }, marcas)).toBeNull();
    expect(aFilaPropio({ numero: "CI9", unidades: null }, marcas)?.unidades).toBe(0);
  });

  it("Clientes sin pedido gaci no está pendiente", () => {
    expect(clientePendiente({ pedido_gaci: null, remito: null })).toBe(false);
    expect(clientePendiente({ pedido_gaci: "X", remito: "  " })).toBe(true);
  });
});
