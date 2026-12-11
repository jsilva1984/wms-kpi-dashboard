/**
 * Lectura del Excel histórico de Productividad del CD (puro, sin DOM).
 *
 * Replica la regla del reporte HTML original:
 *  - Por hoja, el encabezado se busca en las primeras 10 filas: columnas (minúsculas, trim)
 *    `usuario_nombre`, `fecha`, `marca`, `tipo_proceso`, `unidades` y opcional `tipo`.
 *    Sin encabezado → hoja "ignorada".
 *  - Artículo por nombre de hoja (Grupo C / Shoes → SHOES; Grupo B / materiales → MATERIALES;
 *    resto → ROPA). Si hay columna `tipo` y su valor se reconoce, gana sobre la hoja.
 *  - Deduplicación entre hojas: clave marca|fecha|artículo; si una hoja posterior trae una
 *    clave que ya trajo una hoja anterior, esas filas se descartan (duplicadas).
 *
 * Salida: resumen por hoja (`HojaLeida`) + body compacto de POST /api/productividad/importar-excel.
 */

import type { Articulo, HojaLeida, ImportarExcelBody } from "@/schemas/productividad/productividad";

export type HojaXlsx = { nombre: string; filas: string[][] };

export type ResultadoLecturaExcel = {
  hojas: HojaLeida[];
  /** null si no quedó ninguna fila válida. */
  body: ImportarExcelBody | null;
  desde: string | null;
  hasta: string | null;
  /** Filas que van en el body (válidas y no duplicadas). */
  filas: number;
};

const FILAS_BUSQUEDA_ENCABEZADO = 10;
const LARGO_MAX_ARCHIVO = 200;

const COLUMNAS_REQUERIDAS = ["usuario_nombre", "fecha", "marca", "tipo_proceso", "unidades"] as const;
type ColumnaRequerida = (typeof COLUMNAS_REQUERIDAS)[number];
type Columnas = Record<ColumnaRequerida, number> & { tipo: number | null };

/* ---------------- Normalizaciones ---------------- */

const colapsar = (v: string): string => v.replace(/\s+/g, " ").trim();

/** Artículo según el nombre de la hoja. */
export function articuloDeHoja(nombre: string): Articulo {
  const n = nombre.toUpperCase();
  if (/GRUPO\s*C|SHOE|CALZADO/.test(n)) return "SHOES";
  if (/GRUPO\s*B|MATERIAL|EMPAQUE|PACKAGING|VIDRIERA|PROMO/.test(n)) return "MATERIALES";
  return "ROPA";
}

/** Artículo según la columna `tipo` (null si no se reconoce: se usa el de la hoja). */
export function articuloDeTipo(tipo: string): Articulo | null {
  const t = tipo.toUpperCase();
  if (/SHOE|CALZ/.test(t)) return "SHOES";
  if (/MATER|EMPAQ|PACKAG|VIDRIER|PROMO/.test(t)) return "MATERIALES";
  if (/APPAR|ROPA|RESTO|INDUM/.test(t)) return "ROPA";
  return null;
}

const DIA_MS = 86_400_000;

function isoValida(a: number, m: number, d: number): string | null {
  if (!Number.isInteger(a) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (a < 1900 || a > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const fecha = new Date(Date.UTC(a, m - 1, d));
  if (fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== m - 1 || fecha.getUTCDate() !== d) {
    return null;
  }
  return fecha.toISOString().slice(0, 10);
}

/**
 * Fecha 'YYYY-MM-DD' desde: número serial de Excel (20000–80000), 'YYYY-MM-DD…' o
 * 'dd/mm/yyyy' (año de 2 dígitos → 2000+). null si no se reconoce.
 */
export function parsearFecha(valor: string): string | null {
  const v = valor.trim();
  if (v === "") return null;

  if (/^-?\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
    return new Date((Math.floor(n) - 25569) * DIA_MS).toISOString().slice(0, 10);
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (iso) return isoValida(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(v);
  if (dmy) {
    const anio = dmy[3]?.length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return isoValida(anio, Number(dmy[2]), Number(dmy[1]));
  }
  return null;
}

/** Unidades: número finito ≥ 0, redondeado. null si vacío o inválido. */
export function parsearUnidades(valor: string): number | null {
  const v = valor.trim();
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/* ---------------- Encabezado ---------------- */

function buscarEncabezado(filas: readonly string[][]): { fila: number; columnas: Columnas } | null {
  const limite = Math.min(filas.length, FILAS_BUSQUEDA_ENCABEZADO);
  for (let i = 0; i < limite; i++) {
    const celdas = (filas[i] ?? []).map((c) => c.trim().toLowerCase());
    const idx = (nombre: string): number => celdas.indexOf(nombre);
    if (COLUMNAS_REQUERIDAS.every((c) => idx(c) >= 0)) {
      const tipo = idx("tipo");
      return {
        fila: i,
        columnas: {
          usuario_nombre: idx("usuario_nombre"),
          fecha: idx("fecha"),
          marca: idx("marca"),
          tipo_proceso: idx("tipo_proceso"),
          unidades: idx("unidades"),
          tipo: tipo >= 0 ? tipo : null,
        },
      };
    }
  }
  return null;
}

/* ---------------- Lectura ---------------- */

type FilaLeida = {
  nombre: string;
  fecha: string;
  marca: string;
  proceso: string;
  articulo: Articulo;
  unidades: number;
};

const claveDe = (f: { marca: string; fecha: string; articulo: Articulo }): string =>
  `${f.marca}|${f.fecha}|${f.articulo}`;

/** Índice de `valor` en el diccionario (lo agrega si no está). */
function indiceEn(dic: string[], mapa: Map<string, number>, valor: string): number {
  let i = mapa.get(valor);
  if (i === undefined) {
    i = dic.length;
    dic.push(valor);
    mapa.set(valor, i);
  }
  return i;
}

/**
 * Interpreta las hojas de un libro (`leerLibroXlsx`) con la regla del reporte original.
 * `archivo` = nombre del archivo (se recorta a 200 caracteres para el body).
 */
export function leerExcel(libro: readonly HojaXlsx[], archivo: string): ResultadoLecturaExcel {
  const hojas: HojaLeida[] = [];
  /** Claves marca|fecha|artículo que ya aportó alguna hoja anterior. */
  const clavesPrevias = new Set<string>();

  const nombres: string[] = [];
  const marcas: string[] = [];
  const procesos: string[] = [];
  const mNombres = new Map<string, number>();
  const mMarcas = new Map<string, number>();
  const mProcesos = new Map<string, number>();
  const tuplas: ImportarExcelBody["filas"] = [];
  let desdeTotal: string | null = null;
  let hastaTotal: string | null = null;

  for (const hoja of libro) {
    const encabezado = buscarEncabezado(hoja.filas);
    if (!encabezado) {
      hojas.push({
        nombre: hoja.nombre,
        estado: "ignorada",
        filas: 0,
        duplicadas: 0,
        invalidas: 0,
        desde: null,
        hasta: null,
        articulo: null,
      });
      continue;
    }

    const { columnas: c } = encabezado;
    const articuloHoja = articuloDeHoja(hoja.nombre);
    const validas: FilaLeida[] = [];
    let invalidas = 0;

    for (let i = encabezado.fila + 1; i < hoja.filas.length; i++) {
      const fila = hoja.filas[i] ?? [];
      if (fila.every((v) => v.trim() === "")) continue;
      const celda = (col: number): string => fila[col] ?? "";

      const nombre = colapsar(celda(c.usuario_nombre));
      const fecha = parsearFecha(celda(c.fecha));
      const marca = colapsar(celda(c.marca)).toUpperCase();
      const proceso = colapsar(celda(c.tipo_proceso)).toUpperCase();
      const unidades = parsearUnidades(celda(c.unidades));
      if (nombre === "" || fecha === null || marca === "" || proceso === "" || unidades === null) {
        invalidas++;
        continue;
      }
      const articulo = (c.tipo !== null ? articuloDeTipo(celda(c.tipo)) : null) ?? articuloHoja;
      validas.push({ nombre, fecha, marca, proceso, articulo, unidades });
    }

    const clavesHoja = new Set<string>();
    let duplicadas = 0;
    let aceptadas = 0;
    let desde: string | null = null;
    let hasta: string | null = null;
    for (const f of validas) {
      const clave = claveDe(f);
      if (clavesPrevias.has(clave)) {
        duplicadas++;
        continue;
      }
      clavesHoja.add(clave);
      aceptadas++;
      if (desde === null || f.fecha < desde) desde = f.fecha;
      if (hasta === null || f.fecha > hasta) hasta = f.fecha;
      tuplas.push([
        indiceEn(nombres, mNombres, f.nombre),
        f.fecha,
        indiceEn(marcas, mMarcas, f.marca),
        indiceEn(procesos, mProcesos, f.proceso),
        f.articulo,
        f.unidades,
      ]);
    }
    for (const k of clavesHoja) clavesPrevias.add(k);

    if (desde !== null && (desdeTotal === null || desde < desdeTotal)) desdeTotal = desde;
    if (hasta !== null && (hastaTotal === null || hasta > hastaTotal)) hastaTotal = hasta;

    hojas.push({
      nombre: hoja.nombre,
      estado: aceptadas > 0 ? "ok" : "sin filas",
      filas: aceptadas,
      duplicadas,
      invalidas,
      desde,
      hasta,
      articulo: c.tipo !== null ? "según columna TIPO" : articuloHoja,
    });
  }

  const nombreArchivo = archivo.trim().slice(0, LARGO_MAX_ARCHIVO) || "productividad.xlsx";
  return {
    hojas,
    body:
      tuplas.length > 0 ? { archivo: nombreArchivo, nombres, marcas, procesos, filas: tuplas } : null,
    desde: desdeTotal,
    hasta: hastaTotal,
    filas: tuplas.length,
  };
}
