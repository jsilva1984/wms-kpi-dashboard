// Packing List (Listado de Empaque) de exportaciones: lectura del Excel que arma
// Logística (hojas Resumen y Detalle), validación y reparto del peso neto.
// Port fiel de applogistica/dashboard-logistico/src/lib/exportacionesPl.ts. El cliente
// (ClienteExportacion, PAISES_EXPORTACION, clienteCompleto) vive en el contrato
// src/schemas/exportaciones/exportaciones.ts.
//
// Todo el cálculo se hace en gramos enteros: con decimales de kg la suma de los
// renglones no siempre cierra exacta con el peso de la caja por errores de coma flotante.

/** El WMS no maneja lote para estos artículos; el PL del modelo siempre lleva "77". */
export const LOTE_FIJO = "77";
/** Tara de la caja: el peso neto es el bruto menos 1 kg. */
export const TARA_CAJA_G = 1000;

export const HOJA_RESUMEN = "Resumen";
export const HOJA_DETALLE = "Detalle";
export const COLUMNAS_RESUMEN = ["Numero Caja", "Contenedor", "Unidades", "Peso Bruto"] as const;
export const COLUMNAS_DETALLE = ["Contenedor", "Articulo", "Descripcion", "Cod Color", "Talle", "Unidades", "Grupo"] as const;

export interface AlertaPl {
  nivel: "error" | "aviso";
  mensaje: string;
  detalle?: string;
}

export type UnidadMedida = "UN" | "PAR";

/**
 * Los grupos de calzado y medias se cuentan en pares; el resto de la mercadería, en unidades.
 * La columna GRUPO es solo informativa del archivo: se usa para esta regla y no se imprime en el PL.
 */
export const GRUPOS_EN_PARES = ["shoes", "medias"] as const;

// "Número Caja", "numero caja" y "NUMERO  CAJA" son la misma columna: se compara sin
// tildes, mayúsculas ni espacios de más, porque el Excel lo arma cada uno a mano.
const normalizar = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export function unidadPorGrupo(grupo: unknown): UnidadMedida {
  return (GRUPOS_EN_PARES as readonly string[]).includes(normalizar(grupo)) ? "PAR" : "UN";
}

export interface RenglonPl {
  articulo: string;
  descripcion: string;
  color: string;
  talle: string;
  unidades: number;
  unidadMedida: UnidadMedida;
  /** Peso neto asignado, en gramos (ya con el reparto del redondeo). */
  pesoNetoG: number;
  /** Peso exacto que le correspondería, en gramos (puede tener decimales). */
  pesoExactoG: number;
  /** Recibió 1 g del reparto del redondeo. */
  ajustado: boolean;
}

export interface CajaPl {
  numero: number;
  contenedor: string;
  unidades: number;
  /** Unidad de la caja; null si mezcla PAR y UN (en el PL no se imprime ninguna). */
  unidadMedida: UnidadMedida | null;
  pesoBrutoG: number;
  pesoNetoG: number;
  /** Gramos repartidos de a 1 para que la caja cierre exacta. */
  gramosRepartidos: number;
  renglones: RenglonPl[];
}

export interface TotalesPl {
  cajas: number;
  unidades: number;
  pesoNetoG: number;
  pesoBrutoG: number;
}

export interface ResultadoPl {
  /** Vacío si hay algún error (el PL no se puede generar). */
  cajas: CajaPl[];
  alertas: AlertaPl[];
  totales: TotalesPl;
  renglonesDetalle: number;
}

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * Número desde la celda: acepta números y textos con coma decimal ("9,85"). El lector del
 * proyecto (leerLibroXlsx) devuelve todo como texto: un número de Excel llega como "9.85".
 */
function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const enteroPositivo = (v: unknown) => {
  const n = numero(v);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
};

/** kg con 3 decimales y coma, sin separador de miles (como el PL del modelo: "5675,000"). */
export function formatoKg(gramos: number): string {
  const signo = gramos < 0 ? "-" : "";
  const g = Math.abs(Math.round(gramos));
  return `${signo}${Math.floor(g / 1000)},${String(g % 1000).padStart(3, "0")}`;
}

/**
 * Volumen total en m³ desde lo que escribe el usuario: acepta coma o punto decimal.
 * Devuelve null si está vacío, no es un número o no es mayor a 0.
 */
export function parsearVolumen(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  const t = texto(v).replace(/\s/g, "");
  if (!/^\d*[.,]?\d+$|^\d+[.,]$/.test(t)) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** "3,45": coma decimal y hasta 3 decimales sin ceros sobrantes. */
export function formatoVolumen(m3: number): string {
  return String(Math.round(m3 * 1000) / 1000).replace(".", ",");
}

/** Cantidad con 3 decimales como en el modelo ("32,000"). */
export const formatoCantidad = (unidades: number) => formatoKg(unidades * 1000);

export const colorTalleLote = (r: Pick<RenglonPl, "color" | "talle">) => `${r.color} - ${r.talle} - ${LOTE_FIJO}`;

/** Una hoja del Excel ya leída: filas como arreglos de celdas, la primera con los encabezados. */
export interface HojaCruda {
  nombre: string;
  filas: readonly (readonly unknown[])[];
}

interface HojaLeida {
  filas: Record<string, unknown>[];
  /** Número de fila del Excel de cada fila (para los mensajes). */
  numeroFila: number[];
}

function leerHoja(hojas: readonly HojaCruda[], nombre: string, columnas: readonly string[], alertas: AlertaPl[]): HojaLeida | null {
  const hoja = hojas.find((h) => normalizar(h.nombre) === normalizar(nombre));
  if (!hoja) {
    alertas.push({
      nivel: "error",
      mensaje: `Falta la hoja “${nombre}”.`,
      detalle: `Hojas encontradas: ${hojas.map((h) => h.nombre).join(", ") || "ninguna"}. Usá la plantilla de ejemplo como referencia.`,
    });
    return null;
  }
  const matriz = hoja.filas;
  const encabezados = (matriz[0] ?? []).map(texto);
  const indices = new Map<string, number>();
  encabezados.forEach((e, i) => {
    const n = normalizar(e);
    if (n && !indices.has(n)) indices.set(n, i);
  });
  const faltan = columnas.filter((c) => !indices.has(normalizar(c)));
  if (faltan.length) {
    alertas.push({
      nivel: "error",
      mensaje: `${faltan.length === 1 ? "Falta la columna" : "Faltan las columnas"} ${faltan.map((c) => `“${c}”`).join(", ")} en la hoja ${nombre}.`,
      detalle: `Se encontraron: ${encabezados.filter(Boolean).join(", ") || "ninguna"}. Renombrá la columna en el Excel y volvé a subirlo.`,
    });
    return null;
  }
  const filas: Record<string, unknown>[] = [];
  const numeroFila: number[] = [];
  matriz.slice(1).forEach((fila, i) => {
    if (!Array.isArray(fila) || fila.every((c) => texto(c) === "")) return;
    const obj: Record<string, unknown> = {};
    for (const c of columnas) obj[c] = fila[indices.get(normalizar(c)) as number];
    filas.push(obj);
    numeroFila.push(i + 2);
  });
  if (filas.length === 0) {
    alertas.push({ nivel: "error", mensaje: `La hoja ${nombre} no tiene filas con datos.` });
    return null;
  }
  return { filas, numeroFila };
}

// Muestra hasta 5 ejemplos para que el mensaje no sea interminable con un Excel muy roto.
const ejemplos = (items: string[]) => (items.length > 5 ? `${items.slice(0, 5).join(", ")} y ${items.length - 5} más` : items.join(", "));

/**
 * Reparte el peso neto de la caja entre los renglones según sus unidades.
 * Cada renglón recibe neto × unidades ÷ unidades de la caja, truncado al gramo; los gramos que
 * faltan para llegar al neto se suman de a 1 a los renglones con mayor resto descartado (si
 * empatan, al de más unidades y después al primero). Así cada renglón queda a menos de 1 g de
 * su peso exacto y la caja cierra exacta. Repartir por artículo y después por talle da lo mismo,
 * porque la proporción es lineal en las unidades.
 */
export function repartirPesoNeto(pesoNetoG: number, unidades: readonly number[]): { gramos: number[]; ajustados: boolean[]; repartidos: number } {
  const total = unidades.reduce((a, b) => a + b, 0);
  if (total <= 0 || pesoNetoG < 0 || !Number.isInteger(pesoNetoG)) {
    throw new Error("No se puede repartir el peso: la caja no tiene unidades o el peso neto no es válido.");
  }
  const base = unidades.map((u) => Math.floor((pesoNetoG * u) / total));
  const restos = unidades.map((u) => (pesoNetoG * u) % total);
  const repartidos = pesoNetoG - base.reduce((a, b) => a + b, 0);
  const orden = unidades.map((_, i) => i).sort((a, b) => restos[b] - restos[a] || unidades[b] - unidades[a] || a - b);
  const ajustados = unidades.map(() => false);
  for (const i of orden.slice(0, repartidos)) {
    base[i] += 1;
    ajustados[i] = true;
  }
  return { gramos: base, ajustados, repartidos };
}

export const totalesVacios: TotalesPl = { cajas: 0, unidades: 0, pesoNetoG: 0, pesoBrutoG: 0 };

/** Valida y calcula el PL desde las hojas ya leídas del Excel. */
export function procesarHojasPl(hojas: readonly HojaCruda[]): ResultadoPl {
  const alertas: AlertaPl[] = [];
  const resumen = leerHoja(hojas, HOJA_RESUMEN, COLUMNAS_RESUMEN, alertas);
  const detalle = leerHoja(hojas, HOJA_DETALLE, COLUMNAS_DETALLE, alertas);
  if (!resumen || !detalle) return { cajas: [], alertas, totales: totalesVacios, renglonesDetalle: detalle?.filas.length ?? 0 };

  // ---- Resumen: una fila por caja ----
  const cajasResumen: { numero: number; contenedor: string; unidades: number | null; pesoBrutoG: number }[] = [];
  const sinContenedor: number[] = [];
  const numeroInvalido: string[] = [];
  const sinPeso: string[] = [];
  const pesoChico: string[] = [];
  resumen.filas.forEach((f, i) => {
    const fila = resumen.numeroFila[i];
    const contenedor = texto(f["Contenedor"]);
    if (!contenedor) {
      sinContenedor.push(fila);
      return;
    }
    const nro = enteroPositivo(f["Numero Caja"]);
    if (nro === null) numeroInvalido.push(`${contenedor} (fila ${fila})`);
    const bruto = numero(f["Peso Bruto"]);
    if (bruto === null) sinPeso.push(`${contenedor} (fila ${fila})`);
    else if (bruto <= TARA_CAJA_G / 1000) pesoChico.push(`${contenedor}: ${formatoKg(Math.round(bruto * 1000))} kg`);
    const u = numero(f["Unidades"]);
    cajasResumen.push({ numero: nro ?? 0, contenedor, unidades: u, pesoBrutoG: bruto === null ? 0 : Math.round(bruto * 1000) });
  });
  if (sinContenedor.length) alertas.push({ nivel: "error", mensaje: "Hay filas del Resumen sin contenedor.", detalle: `Filas ${ejemplos(sinContenedor.map(String))}.` });
  if (numeroInvalido.length) alertas.push({ nivel: "error", mensaje: "Hay cajas sin número de caja válido (tiene que ser un entero mayor a 0).", detalle: ejemplos(numeroInvalido) });
  if (sinPeso.length) alertas.push({ nivel: "error", mensaje: "Hay cajas sin peso bruto. Sin peso no se puede calcular el neto.", detalle: ejemplos(sinPeso) });
  if (pesoChico.length) {
    alertas.push({
      nivel: "error",
      mensaje: "Hay cajas con peso bruto de 1 kg o menos: el peso neto daría cero o negativo.",
      detalle: `${ejemplos(pesoChico)}. Revisá que esté en kg (no en gramos).`,
    });
  }

  const repetidos = <T,>(valores: T[]) => [...new Set(valores.filter((v, i) => valores.indexOf(v) !== i))];
  const nrosRepetidos = repetidos(cajasResumen.filter((c) => c.numero > 0).map((c) => c.numero));
  if (nrosRepetidos.length) {
    alertas.push({
      nivel: "error",
      mensaje: `Número de caja repetido: ${nrosRepetidos.join(", ")}.`,
      detalle: nrosRepetidos
        .map((n) => `Caja ${n}: ${cajasResumen.filter((c) => c.numero === n).map((c) => c.contenedor).join(" y ")}`)
        .join(" · "),
    });
  }
  const contRepetidos = repetidos(cajasResumen.map((c) => c.contenedor));
  if (contRepetidos.length) alertas.push({ nivel: "error", mensaje: "Hay contenedores repetidos en el Resumen.", detalle: ejemplos(contRepetidos) });

  // ---- Detalle: un renglón por artículo y talle ----
  const contenedoresResumen = new Set(cajasResumen.map((c) => c.contenedor));
  const porContenedor = new Map<string, Omit<RenglonPl, "pesoNetoG" | "pesoExactoG" | "ajustado">[]>();
  const huerfanos = new Map<string, { renglones: number; unidades: number }>();
  const renglonInvalido: string[] = [];
  detalle.filas.forEach((f, i) => {
    const fila = detalle.numeroFila[i];
    const contenedor = texto(f["Contenedor"]);
    const articulo = texto(f["Articulo"]);
    const unidades = enteroPositivo(f["Unidades"]);
    if (!contenedor || !articulo || unidades === null) {
      renglonInvalido.push(`fila ${fila}`);
      return;
    }
    if (!contenedoresResumen.has(contenedor)) {
      const h = huerfanos.get(contenedor) ?? { renglones: 0, unidades: 0 };
      h.renglones += 1;
      h.unidades += unidades;
      huerfanos.set(contenedor, h);
      return;
    }
    const lista = porContenedor.get(contenedor) ?? [];
    lista.push({
      articulo,
      descripcion: texto(f["Descripcion"]),
      color: texto(f["Cod Color"]),
      talle: texto(f["Talle"]),
      unidades,
      unidadMedida: unidadPorGrupo(f["Grupo"]),
    });
    porContenedor.set(contenedor, lista);
  });
  if (renglonInvalido.length) {
    alertas.push({
      nivel: "error",
      mensaje: "Hay renglones del Detalle sin contenedor, sin artículo o con unidades inválidas (tienen que ser enteros mayores a 0).",
      detalle: `Hoja Detalle, ${ejemplos(renglonInvalido)}.`,
    });
  }
  for (const [contenedor, h] of huerfanos) {
    alertas.push({
      nivel: "error",
      mensaje: `El contenedor ${contenedor} está en Detalle pero no en Resumen.`,
      detalle: `${h.renglones} renglones, ${h.unidades} unidades. Agregalo al Resumen con su número de caja y peso, o borralo del Detalle.`,
    });
  }
  const vacias = cajasResumen.filter((c) => !porContenedor.has(c.contenedor)).map((c) => c.contenedor);
  if (vacias.length) {
    alertas.push({
      nivel: "error",
      mensaje:
        vacias.length === 1
          ? `El contenedor ${vacias[0]} está en Resumen pero no tiene renglones en Detalle.`
          : "Hay contenedores del Resumen sin renglones en Detalle.",
      detalle: `${vacias.length === 1 ? "" : `${ejemplos(vacias)}. `}La caja saldría vacía en el PL: agregá sus renglones o sacala del Resumen.`,
    });
  }

  // Unidades del Resumen que no cierran: no frenan el PL (manda el Detalle), pero se avisa.
  for (const c of cajasResumen) {
    const det = (porContenedor.get(c.contenedor) ?? []).reduce((a, r) => a + r.unidades, 0);
    if (c.unidades !== null && det > 0 && c.unidades !== det) {
      alertas.push({
        nivel: "aviso",
        mensaje: `Unidades no coinciden en la caja ${c.numero || c.contenedor}: Resumen dice ${c.unidades}, Detalle suma ${det}.`,
        detalle: "Se usa lo de Detalle; corregí el Resumen si corresponde.",
      });
    }
  }

  // Las cajas no deberían mezclar unidades. Si pasa no se frena: el PL sale igual, pero la fila
  // Total Caja queda sin unidad (sumar pares con unidades no tiene sentido) y se avisa cuál es.
  for (const c of cajasResumen) {
    const unidadesCaja = new Set((porContenedor.get(c.contenedor) ?? []).map((r) => r.unidadMedida));
    if (unidadesCaja.size > 1) {
      alertas.push({
        nivel: "aviso",
        mensaje: `La caja ${c.numero || c.contenedor} mezcla PAR y UN.`,
        detalle: `Contenedor ${c.contenedor}. En el PL su fila Total Caja sale sin unidad; revisá la columna GRUPO si no corresponde.`,
      });
    }
  }

  if (alertas.some((a) => a.nivel === "error")) return { cajas: [], alertas, totales: totalesVacios, renglonesDetalle: detalle.filas.length };

  const cajas: CajaPl[] = cajasResumen
    .map((c) => {
      const base = porContenedor.get(c.contenedor) ?? [];
      const unidades = base.reduce((a, r) => a + r.unidades, 0);
      const pesoNetoG = c.pesoBrutoG - TARA_CAJA_G;
      const { gramos, ajustados, repartidos } = repartirPesoNeto(
        pesoNetoG,
        base.map((r) => r.unidades),
      );
      return {
        numero: c.numero,
        contenedor: c.contenedor,
        unidades,
        unidadMedida: new Set(base.map((r) => r.unidadMedida)).size === 1 ? base[0].unidadMedida : null,
        pesoBrutoG: c.pesoBrutoG,
        pesoNetoG,
        gramosRepartidos: repartidos,
        renglones: base.map((r, i) => ({
          ...r,
          pesoNetoG: gramos[i],
          pesoExactoG: (pesoNetoG * r.unidades) / unidades,
          ajustado: ajustados[i],
        })),
      };
    })
    .sort((a, b) => a.numero - b.numero);

  const totales: TotalesPl = {
    cajas: cajas.length,
    unidades: cajas.reduce((a, c) => a + c.unidades, 0),
    pesoNetoG: cajas.reduce((a, c) => a + c.pesoNetoG, 0),
    pesoBrutoG: cajas.reduce((a, c) => a + c.pesoBrutoG, 0),
  };
  return { cajas, alertas, totales, renglonesDetalle: detalle.filas.length };
}

/** Celda de la plantilla: texto o número (lo que acepta escribirXlsx). */
export type CeldaPlantilla = string | number;

/** Filas de muestra de la plantilla de ejemplo (validan sin errores). */
export const PLANTILLA_RESUMEN: readonly (readonly CeldaPlantilla[])[] = [
  [...COLUMNAS_RESUMEN],
  [1, "PA1547465", 6, 1.85],
  [2, "PA1565033", 5, 2.1],
  [3, "PA1570001", 4, 1.4],
];
export const PLANTILLA_DETALLE: readonly (readonly CeldaPlantilla[])[] = [
  [...COLUMNAS_DETALLE],
  ["PA1547465", "V2711331", "SANDALIAS FRANNY 17-20", "46", "17", 2, "Shoes"],
  ["PA1547465", "V2711331", "SANDALIAS FRANNY 17-20", "46", "18", 2, "Shoes"],
  ["PA1547465", "V2711371", "ZAPATILLAS PEKIN G 16-20", "15", "16", 2, "Shoes"],
  ["PA1565033", "I2613221", "BUZO RED APOLO S-L", "35", "S", 3, "Indumentaria"],
  ["PA1565033", "I2613221", "BUZO RED APOLO S-L", "35", "M", 2, "Indumentaria"],
  ["PA1570001", "M3300112", "MEDIAS LISAS 3 PARES", "10", "1", 4, "Medias"],
];

/** Nombre del archivo: PL_<País>_<Nro. Interno>.pdf, sin caracteres que Windows no acepta. */
export function nombreArchivoPl(paisNombre: string, nroInterno: string): string {
  const limpio = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\s*\/\s*/g, "-")
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, "_")
      .trim();
  return `PL_${limpio(paisNombre)}_${limpio(nroInterno)}.pdf`;
}
