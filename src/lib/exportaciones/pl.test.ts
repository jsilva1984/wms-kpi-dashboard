import { describe, expect, it } from "vitest";

import { escribirXlsx, type Celda } from "@/lib/productividad/escribirXlsx";
import type { ClienteExportacion } from "@/schemas/exportaciones/exportaciones";

import { generarPdfPl } from "./pdfPl";
import {
  colorTalleLote,
  COLUMNAS_DETALLE,
  COLUMNAS_RESUMEN,
  formatoCantidad,
  formatoKg,
  formatoVolumen,
  nombreArchivoPl,
  parsearVolumen,
  PLANTILLA_DETALLE,
  PLANTILLA_RESUMEN,
  procesarHojasPl,
  repartirPesoNeto,
  unidadPorGrupo,
  type HojaCruda,
} from "./pl";
import { armarPlantillaPl, procesarExcelPl } from "./plExcel";

const RESUMEN = [...COLUMNAS_RESUMEN];
const DETALLE = [...COLUMNAS_DETALLE];

const hojas = (resumen: unknown[][], detalle: unknown[][]): HojaCruda[] => [
  { nombre: "Resumen", filas: [RESUMEN, ...resumen] },
  { nombre: "Detalle", filas: [DETALLE, ...detalle] },
];

const aBuffer = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** Excel real en memoria, armado con el escritor del proyecto (como lo sube el navegador). */
const excel = async (libro: { nombre: string; filas: readonly (readonly Celda[])[] }[]) => aBuffer(await escribirXlsx(libro));

const errores = (r: ReturnType<typeof procesarHojasPl>) => r.alertas.filter((a) => a.nivel === "error").map((a) => a.mensaje);

const clienteUy: ClienteExportacion = {
  pais: "UY",
  codigo: "1",
  razonSocial: "ALTAMI S.A.S.",
  idFiscal: "55-00000001-8",
  direccion: "CALLE 1",
  ciudad: "MONTEVIDEO",
  paisNombre: "URUGUAY",
  actualizadoEn: null,
};

describe("repartirPesoNeto", () => {
  it("reparte en proporción a las unidades (ejemplo del usuario: 50 un, 10 kg)", () => {
    const { gramos, repartidos } = repartirPesoNeto(10_000, [20, 10, 10, 10]);
    expect(gramos).toEqual([4000, 2000, 2000, 2000]);
    expect(repartidos).toBe(0);
  });

  it("reparte los gramos que faltan de a 1 y cierra exacto (empate total: al primero)", () => {
    // 1000 g en 3 renglones de 1 unidad: 333,33 cada uno → falta 1 g.
    const r = repartirPesoNeto(1000, [1, 1, 1]);
    expect(r.gramos).toEqual([334, 333, 333]);
    expect(r.ajustados).toEqual([true, false, false]);
    expect(r.repartidos).toBe(1);
  });

  it("el gramo va al renglón con mayor resto aunque tenga menos unidades", () => {
    // 10 g en [3, 3, 1]: exactos 4,29 / 4,29 / 1,43 → el de 1 unidad descarta más.
    expect(repartirPesoNeto(10, [3, 3, 1]).gramos).toEqual([4, 4, 2]);
  });

  it("con empate de resto, prioriza el renglón con más unidades", () => {
    // 2 g en [1, 4, 1]: exactos 0,33 / 1,33 / 0,33 → mismo resto en los tres.
    expect(repartirPesoNeto(2, [1, 4, 1]).gramos).toEqual([0, 2, 0]);
  });

  it("cada renglón queda a menos de 1 g de su valor exacto y la suma da el neto", () => {
    const unidades = [1, 2, 3, 1, 1, 7, 2, 2, 5, 1, 3];
    const neto = 10_760;
    const total = unidades.reduce((a, b) => a + b, 0);
    const { gramos } = repartirPesoNeto(neto, unidades);
    expect(gramos.reduce((a, b) => a + b, 0)).toBe(neto);
    gramos.forEach((g, i) => expect(Math.abs(g - (neto * unidades[i]) / total)).toBeLessThan(1));
  });

  it("rechaza una caja sin unidades o un peso negativo", () => {
    expect(() => repartirPesoNeto(1000, [])).toThrow();
    expect(() => repartirPesoNeto(-5, [1])).toThrow();
  });
});

describe("procesarHojasPl", () => {
  it("calcula neto = bruto − 1 kg y cierra exacta cada caja", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [1, "PA1", 3, 2.5],
          [2, "PA2", 7, 3.333],
        ],
        [
          ["PA1", "A1", "REMERA", "02", "S", 1],
          ["PA1", "A1", "REMERA", "02", "M", 2],
          ["PA2", "B1", "BUZO", "9C", "1", 3],
          ["PA2", "B1", "BUZO", "9C", "2", 2],
          ["PA2", "B2", "BUZO 2", "15", "3", 2],
        ],
      ),
    );
    expect(errores(r)).toEqual([]);
    expect(r.cajas.map((c) => c.pesoNetoG)).toEqual([1500, 2333]);
    for (const c of r.cajas) expect(c.renglones.reduce((a, x) => a + x.pesoNetoG, 0)).toBe(c.pesoNetoG);
    expect(r.cajas[0].renglones.map((x) => x.pesoNetoG)).toEqual([500, 1000]);
    expect(r.totales).toEqual({ cajas: 2, unidades: 10, pesoNetoG: 3833, pesoBrutoG: 5833 });
  });

  it("acepta pesos como texto con coma y encabezados con tildes o mayúsculas", () => {
    const r = procesarHojasPl([
      { nombre: "RESUMEN", filas: [["Número Caja", "contenedor", "UNIDADES", "Peso  Bruto"], [1, "PA1", 2, "1,850"]] },
      {
        nombre: "detalle",
        filas: [
          ["Contenedor", "Artículo", "Descripción", "Cod Color", "Talle", "Unidades", "GRUPO"],
          ["PA1", "A1", "X", "02", "S", 2, "Shoes"],
        ],
      },
    ]);
    expect(errores(r)).toEqual([]);
    expect(r.cajas[0].pesoNetoG).toBe(850);
  });

  it("acepta todo como texto, como lo devuelve leerLibroXlsx (punto decimal de Excel)", () => {
    const r = procesarHojasPl(
      hojas(
        [
          ["1", "PA1", "3", "9.85"],
          ["2", "PA2", "2", "18.399999999999999"],
        ],
        [
          ["PA1", "A1", "REMERA", "02", "S", "3", "Indumentaria"],
          ["PA2", "A1", "REMERA", "02", "M", "2", "Indumentaria"],
        ],
      ),
    );
    expect(errores(r)).toEqual([]);
    expect(r.cajas.map((c) => c.pesoBrutoG)).toEqual([9850, 18400]);
    expect(r.cajas.map((c) => c.pesoNetoG)).toEqual([8850, 17400]);
  });

  it("ordena las cajas por número de caja", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [2, "PA2", 1, 2],
          [1, "PA1", 1, 2],
        ],
        [
          ["PA2", "A", "X", "1", "1", 1],
          ["PA1", "B", "Y", "1", "1", 1],
        ],
      ),
    );
    expect(r.cajas.map((c) => c.contenedor)).toEqual(["PA1", "PA2"]);
  });

  it("rechaza un peso bruto de 1 kg o menos (y uno vacío)", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [1, "PA1", 1, 1],
          [2, "PA2", 1, 0.85],
          [3, "PA3", 1, ""],
        ],
        [
          ["PA1", "A", "X", "1", "1", 1],
          ["PA2", "A", "X", "1", "1", 1],
          ["PA3", "A", "X", "1", "1", 1],
        ],
      ),
    );
    expect(r.cajas).toEqual([]);
    expect(errores(r).some((m) => m.includes("sin peso bruto"))).toBe(true);
    const chico = r.alertas.find((a) => a.mensaje.includes("1 kg o menos"));
    expect(chico?.detalle).toContain("PA1: 1,000 kg");
    expect(chico?.detalle).toContain("PA2: 0,850 kg");
  });

  it("avisa los contenedores que no cruzan entre Resumen y Detalle", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [1, "PA1", 1, 2],
          [2, "PA_SIN_DETALLE", 1, 2],
        ],
        [
          ["PA1", "A", "X", "1", "1", 1],
          ["PA_HUERFANO", "A", "X", "1", "1", 4],
          ["PA_HUERFANO", "A", "X", "1", "2", 3],
        ],
      ),
    );
    expect(r.cajas).toEqual([]);
    const huerfano = r.alertas.find((a) => a.mensaje.includes("PA_HUERFANO"));
    expect(huerfano?.mensaje).toBe("El contenedor PA_HUERFANO está en Detalle pero no en Resumen.");
    expect(huerfano?.detalle).toContain("2 renglones, 7 unidades");
    expect(errores(r)).toContain("El contenedor PA_SIN_DETALLE está en Resumen pero no tiene renglones en Detalle.");
  });

  it("falla si falta una hoja o una columna, y dice qué encontró", () => {
    const sinDetalle = procesarHojasPl([
      { nombre: "Resumen", filas: [RESUMEN, [1, "PA1", 1, 2]] },
      { nombre: "Hoja1", filas: [] },
    ]);
    expect(errores(sinDetalle)).toEqual(["Falta la hoja “Detalle”."]);
    expect(sinDetalle.alertas[0].detalle).toContain("Resumen, Hoja1");

    const sinColumna = procesarHojasPl([
      { nombre: "Resumen", filas: [["Numero Caja", "Contenedor", "Unidades", "Peso"], [1, "PA1", 1, 2]] },
      { nombre: "Detalle", filas: [DETALLE, ["PA1", "A", "X", "1", "1", 1]] },
    ]);
    expect(errores(sinColumna)).toEqual(["Falta la columna “Peso Bruto” en la hoja Resumen."]);
    expect(sinColumna.alertas[0].detalle).toContain("Numero Caja, Contenedor, Unidades, Peso");
  });

  it("detecta números de caja repetidos o inválidos y renglones con unidades inválidas", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [1, "PA1", 1, 2],
          [1, "PA2", 1, 2],
          ["x", "PA3", 1, 2],
        ],
        [
          ["PA1", "A", "X", "1", "1", 1],
          ["PA2", "A", "X", "1", "1", 1],
          ["PA3", "A", "X", "1", "1", 0],
          ["PA3", "A", "X", "1", "2", 1.5],
        ],
      ),
    );
    const e = errores(r);
    expect(e).toContain("Número de caja repetido: 1.");
    expect(e.some((m) => m.includes("sin número de caja válido"))).toBe(true);
    expect(e.some((m) => m.includes("unidades inválidas"))).toBe(true);
  });

  it("avisa (sin frenar) si las unidades del Resumen no coinciden con el Detalle", () => {
    const r = procesarHojasPl(hojas([[1, "PA1", 60, 2]], [["PA1", "A", "X", "1", "1", 59]]));
    expect(errores(r)).toEqual([]);
    expect(r.cajas[0].unidades).toBe(59);
    expect(r.alertas).toEqual([
      expect.objectContaining({ nivel: "aviso", mensaje: "Unidades no coinciden en la caja 1: Resumen dice 60, Detalle suma 59." }),
    ]);
  });

  it("ignora filas vacías y falla si una hoja no tiene datos", () => {
    const r = procesarHojasPl(hojas([], [["PA1", "A", "X", "1", "1", 1]]));
    expect(errores(r)).toEqual(["La hoja Resumen no tiene filas con datos."]);
    const conVacias = procesarHojasPl(
      hojas(
        [
          ["", "", "", ""],
          [1, "PA1", 1, 2],
        ],
        [
          ["PA1", "A", "X", "1", "1", 1],
          ["", "", "", "", "", ""],
        ],
      ),
    );
    expect(errores(conVacias)).toEqual([]);
  });
});

describe("procesarExcelPl", () => {
  it("procesa un .xlsx real", async () => {
    const r = await procesarExcelPl(
      await excel([
        { nombre: "Resumen", filas: PLANTILLA_RESUMEN },
        { nombre: "Detalle", filas: PLANTILLA_DETALLE },
      ]),
    );
    expect(errores(r)).toEqual([]);
    expect(r.totales.cajas).toBe(3);
  });

  it("lee pesos tipeados como texto con coma desde el .xlsx", async () => {
    const r = await procesarExcelPl(
      await excel([
        { nombre: "Resumen", filas: [RESUMEN, [1, "PA1", 2, "9,85"], [2, "PA2", 1, 2.1]] },
        { nombre: "Detalle", filas: [DETALLE, ["PA1", "A1", "X", "02", "S", 2, "Shoes"], ["PA2", "A1", "X", "02", "M", 1, ""]] },
      ]),
    );
    expect(errores(r)).toEqual([]);
    expect(r.cajas.map((c) => c.pesoBrutoG)).toEqual([9850, 2100]);
  });

  it("un archivo corrupto sale como error, no como excepción", async () => {
    const basura = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0x13, 0x37, 0x00, 0x00]);
    const r = await procesarExcelPl(aBuffer(basura));
    expect(r.cajas).toEqual([]);
    expect(errores(r)).toEqual(["No se pudo leer el archivo: no es un Excel válido o está dañado."]);
  });

  it("un archivo de texto cualquiera no se cuela como PL", async () => {
    const r = await procesarExcelPl(aBuffer(new TextEncoder().encode("esto no es un excel\n1,2,3")));
    expect(r.cajas).toEqual([]);
    expect(errores(r).length).toBeGreaterThan(0);
  });

  it("un archivo vacío sale como error", async () => {
    const r = await procesarExcelPl(new ArrayBuffer(0));
    expect(r.cajas).toEqual([]);
    expect(errores(r).length).toBeGreaterThan(0);
  });

  it("la plantilla de ejemplo tiene las columnas exactas y valida sin alertas", async () => {
    const bytes = await armarPlantillaPl();
    expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]); // "PK"
    const r = await procesarExcelPl(aBuffer(bytes));
    expect(r.alertas).toEqual([]);
    expect(r.totales.cajas).toBe(3);
    expect(r.cajas.every((c) => c.renglones.reduce((a, x) => a + x.pesoNetoG, 0) === c.pesoNetoG)).toBe(true);
    expect(r.cajas.map((c) => c.unidadMedida)).toEqual(["PAR", "UN", "PAR"]);
  });
});

describe("formatos y PDF", () => {
  it("formatea kg y cantidades como el modelo", () => {
    expect(formatoKg(8850)).toBe("8,850");
    expect(formatoKg(775001)).toBe("775,001");
    expect(formatoKg(43)).toBe("0,043");
    expect(formatoCantidad(5675)).toBe("5675,000");
    expect(colorTalleLote({ color: "9C", talle: "1" })).toBe("9C - 1 - 77");
  });

  it("genera el PDF y exige el Nro. Interno y el volumen", () => {
    const r = procesarHojasPl(hojas([[1, "PA1", 3, 2.5]], [["PA1", "A1", "REMERA", "02", "S", 3]]));
    const doc = generarPdfPl({ resultado: r, cliente: clienteUy, nroInterno: "239128 / 1", volumenM3: 3.45 });
    expect(doc.getNumberOfPages()).toBe(1);
    expect(doc.output("arraybuffer").byteLength).toBeGreaterThan(1000);
    expect(() => generarPdfPl({ resultado: r, cliente: clienteUy, nroInterno: "  ", volumenM3: 3.45 })).toThrow("Falta el Nro. Interno.");
    for (const malo of [Number.NaN, 0, -1]) {
      expect(() => generarPdfPl({ resultado: r, cliente: clienteUy, nroInterno: "1", volumenM3: malo })).toThrow("volumen total");
    }
    expect(() =>
      generarPdfPl({ resultado: r, cliente: clienteUy, nroInterno: "1", volumenM3: undefined as unknown as number }),
    ).toThrow("volumen total");
    expect(() =>
      generarPdfPl({ resultado: procesarHojasPl(hojas([], [])), cliente: clienteUy, nroInterno: "1", volumenM3: 1 }),
    ).toThrow("No hay cajas para armar el PL.");
  });

  it("un PL largo pasa a varias páginas sin romper", () => {
    const resumen = Array.from({ length: 40 }, (_, i) => [i + 1, `PA${i + 1}`, 3, 5]);
    const detalle = resumen.flatMap((f) => [
      [f[1], "A1", "REMERA LARGA DE PRUEBA", "02", "S", 1],
      [f[1], "A1", "REMERA LARGA DE PRUEBA", "02", "M", 2],
    ]);
    const r = procesarHojasPl(hojas(resumen, detalle));
    expect(errores(r)).toEqual([]);
    const doc = generarPdfPl({ resultado: r, cliente: clienteUy, nroInterno: "1", volumenM3: 2.5 });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });

  it("nombre de archivo sin tildes ni caracteres prohibidos", () => {
    expect(nombreArchivoPl("España", "239128 / 1")).toBe("PL_Espana_239128-1.pdf");
  });
});

describe("Grupo y unidad de medida", () => {
  const una = (grupo: unknown) => procesarHojasPl(hojas([[1, "PA1", 2, 2]], [["PA1", "A", "X", "1", "1", 2, grupo]]));

  it("Shoes y Medias son PAR, también con tildes, minúsculas y espacios", () => {
    for (const g of ["SHOES", "Shoes", " shoes ", "MEDIAS", "Medias", "  médias  "]) {
      expect(unidadPorGrupo(g)).toBe("PAR");
    }
    const r = una("Shoes");
    expect(errores(r)).toEqual([]);
    expect(r.cajas[0].renglones[0].unidadMedida).toBe("PAR");
    expect(r.cajas[0].unidadMedida).toBe("PAR");
  });

  it("cualquier otro grupo, vacío o sin valor es UN", () => {
    for (const g of ["Indumentaria", "Accesorios", "", "   ", undefined, null, 5, "Shoes extra"]) {
      expect(unidadPorGrupo(g)).toBe("UN");
    }
    expect(una("Indumentaria").cajas[0].unidadMedida).toBe("UN");
    expect(una("").cajas[0].unidadMedida).toBe("UN");
  });

  it("la columna Grupo es obligatoria", () => {
    const sin = procesarHojasPl([
      { nombre: "Resumen", filas: [RESUMEN, [1, "PA1", 1, 2]] },
      { nombre: "Detalle", filas: [["Contenedor", "Articulo", "Descripcion", "Cod Color", "Talle", "Unidades"], ["PA1", "A", "X", "1", "1", 1]] },
    ]);
    expect(sin.cajas).toEqual([]);
    expect(errores(sin)).toEqual(["Falta la columna “Grupo” en la hoja Detalle."]);
  });

  it("una caja con PAR y UN no frena: avisa cuál es y queda sin unidad", () => {
    const r = procesarHojasPl(
      hojas(
        [
          [1, "PA1", 3, 2.5],
          [2, "PA2", 2, 2],
        ],
        [
          ["PA1", "A", "X", "1", "1", 1, "Shoes"],
          ["PA1", "B", "Y", "1", "1", 2, "Indumentaria"],
          ["PA2", "C", "Z", "1", "1", 2, "Medias"],
        ],
      ),
    );
    expect(errores(r)).toEqual([]);
    expect(r.cajas.map((c) => c.unidadMedida)).toEqual([null, "PAR"]);
    const aviso = r.alertas.find((a) => a.mensaje.includes("mezcla PAR y UN"));
    expect(aviso).toMatchObject({ nivel: "aviso", mensaje: "La caja 1 mezcla PAR y UN." });
    expect(aviso?.detalle).toContain("PA1");
    expect(r.alertas.filter((a) => a.mensaje.includes("mezcla"))).toHaveLength(1);
  });

  it("la plantilla incluye Shoes, Medias y otro grupo", () => {
    const grupos = PLANTILLA_DETALLE.slice(1).map((f) => String(f[6]).toLowerCase());
    expect(grupos).toEqual(expect.arrayContaining(["shoes", "medias"]));
    expect(grupos.some((g) => g !== "shoes" && g !== "medias")).toBe(true);
  });
});

describe("Volumen total", () => {
  it("acepta coma o punto decimal y números", () => {
    expect(parsearVolumen("3,45")).toBe(3.45);
    expect(parsearVolumen("3.45")).toBe(3.45);
    expect(parsearVolumen(" 12 ")).toBe(12);
    expect(parsearVolumen(",5")).toBe(0.5);
    expect(parsearVolumen(2.5)).toBe(2.5);
  });

  it("rechaza vacío, cero, negativo y texto", () => {
    for (const v of ["", "  ", "0", "0,0", "-1", "-2,5", "abc", "3,4,5", "1e3", "3 m3", ",", null, undefined, Number.NaN, 0, -3, Infinity]) {
      expect(parsearVolumen(v)).toBeNull();
    }
  });

  it("se muestra con coma y hasta 3 decimales sin ceros sobrantes", () => {
    expect(formatoVolumen(3.45)).toBe("3,45");
    expect(formatoVolumen(3)).toBe("3");
    expect(formatoVolumen(0.1234567)).toBe("0,123");
    expect(formatoVolumen(2.5)).toBe("2,5");
  });
});
