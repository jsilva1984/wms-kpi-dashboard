import { z } from "zod";

import {
  FilaCargaInicialSchema,
  MARCA_DE_CODIGO,
  STOCK_MAX_VALIDO,
  TEMPORADA_DE_CODIGO,
  type ArchivoCI,
  type FilaCargaInicial,
  type FilaColeccion,
  type FilaResumenCI,
} from "@/schemas/carga-inicial/carga-inicial";

/**
 * Lógica pura de Status Carga Inicial (sin I/O; ver calcular.test.ts). Réplica de las rutas
 * /api/carga-inicial/{detalle,colecciones} del Panel Logístico.
 */

/* ---------------- Número de pedido → marca y temporada ---------------- */

/** CI_<MARCA>_<TEMP>[_sufijo] → { marca, temporada } (posicional por "_", como el Panel). */
export function parseNumero(numero: string): { marca: string; temporada: string } {
  const partes = numero.split("_");
  const marcaCod = (partes[1] ?? "").trim().toUpperCase();
  const tempCod = (partes[2] ?? "").trim().toUpperCase();
  return {
    marca: MARCA_DE_CODIGO[marcaCod] ?? (marcaCod || "SIN MARCA"),
    temporada: TEMPORADA_DE_CODIGO[tempCod] ?? (tempCod || "SIN TEMPORADA"),
  };
}

/* ---------------- CSV de Resumen CI → filas de carga ---------------- */

/** Separa una línea CSV con ";" respetando comillas dobles. */
export function celdasCsv(linea: string): string[] {
  const out: string[] = [];
  let actual = "";
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') {
      if (comillas && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else comillas = !comillas;
    } else if (ch === ";" && !comillas) {
      out.push(actual);
      actual = "";
    } else actual += ch;
  }
  out.push(actual);
  return out.map((c) => c.trim());
}

/** "Fecha creación" → "fecha_creacion", "#SKU" → "sku", "Stock SP" → "stock_sp". */
export function normalizarEncabezado(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const COLUMNAS_TEXTO = [
  "curva", "sku", "master", "descripcion", "grupo", "origen", "cod_color", "color", "cod_talle", "talle",
] as const;
const COLUMNAS_ENTERO = [
  "pedidas", "distribuidas", "pendientes", "stock_sp", "stock", "reservado", "stock_total",
] as const;

function texto(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  return s === "" ? null : s;
}

function entero(v: string | undefined): number {
  const s = (v ?? "").trim().replace(",", ".");
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** "2026-07-30 02:00:28.0" (hora AR del WMS) → "2026-07-30T02:00:28-03:00"; otro formato → null. */
export function fechaCreacionIso(v: string | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec((v ?? "").trim());
  return m ? `${m[1]}T${m[2]}-03:00` : null;
}

/**
 * CSV "CSV Completo" de Resumen CI → filas de carga. Lanza si faltan columnas clave.
 * Las filas sin número se descartan.
 */
export function filasDesdeCsv(csv: string): FilaCargaInicial[] {
  const lineas = csv
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
  if (lineas.length === 0) throw new Error("El CSV vino vacío.");
  const encabezado = celdasCsv(lineas[0]).map(normalizarEncabezado);
  const idx = (col: string) => encabezado.indexOf(col);
  for (const col of ["numero", "pedidas", "distribuidas", "pendientes", "stock_total"]) {
    if (idx(col) === -1) throw new Error(`El CSV no tiene la columna "${col}".`);
  }
  const filas: FilaCargaInicial[] = [];
  for (const linea of lineas.slice(1)) {
    const c = celdasCsv(linea);
    const numero = (c[idx("numero")] ?? "").trim();
    if (!numero) continue;
    const fila: Record<string, unknown> = { numero, fecha_creacion: fechaCreacionIso(c[idx("fecha_creacion")]) };
    for (const col of COLUMNAS_TEXTO) fila[col] = idx(col) === -1 ? null : texto(c[idx(col)]);
    for (const col of COLUMNAS_ENTERO) fila[col] = idx(col) === -1 ? 0 : entero(c[idx(col)]);
    filas.push(FilaCargaInicialSchema.parse(fila));
  }
  return filas;
}

/* ---------------- Líneas compactas (RPC carga_inicial_lineas) ---------------- */

export const LineasRpcSchema = z.object({
  numeros: z.array(z.string()),
  curvas: z.array(z.string()),
  grupos: z.array(z.string()),
  /** [iNumero, iCurva, iGrupo, sku, pedidas, distribuidas, pendientes, stock_total] */
  filas: z.array(
    z.tuple([
      z.number().int(),
      z.number().int(),
      z.number().int(),
      z.string().nullable(),
      z.number(),
      z.number(),
      z.number(),
      z.number(),
    ]),
  ),
});
export type LineasRpc = z.infer<typeof LineasRpcSchema>;

/** Línea ya decodificada con las reglas del Panel aplicadas. */
export type LineaCI = {
  numero: string;
  marca: string;
  temporada: string;
  curva: string;
  grupo: string;
  sku: string | null;
  pedidas: number;
  distribuidas: number;
  aRepartir: number;
  stock: number;
};

/** stock_total absurdo (> 1.000.000) cuenta 0. */
export const stockValido = (n: number): number => (n > STOCK_MAX_VALIDO ? 0 : n);

export function decodificarLineas(rpc: LineasRpc): LineaCI[] {
  const parse = rpc.numeros.map(parseNumero);
  return rpc.filas.map(([iN, iC, iG, sku, pedidas, distribuidas, pendientes, stockTotal]) => {
    const stock = stockValido(stockTotal);
    return {
      numero: rpc.numeros[iN],
      marca: parse[iN].marca,
      temporada: parse[iN].temporada,
      curva: rpc.curvas[iC].trim().toUpperCase() || "SIN CURVA",
      grupo: rpc.grupos[iG].trim() || "SIN GRUPO",
      sku,
      pedidas,
      distribuidas,
      // "A repartir" por línea, antes de sumar (sobre los totales da otro número).
      aRepartir: Math.min(pendientes, stock),
      stock,
    };
  });
}

/* ---------------- Resumen ---------------- */

type Metricas = { pedidas: number; distribuidas: number; aRepartir: number; stock: number };
const sumar = (acc: Metricas, l: Metricas) => {
  acc.pedidas += l.pedidas;
  acc.distribuidas += l.distribuidas;
  acc.aRepartir += l.aRepartir;
  acc.stock += l.stock;
};

/** Agregado por marca · curva · grupo · temporada y totales por pedido (orden alfabético). */
export function resumenDesdeLineas(lineas: readonly LineaCI[]): { filas: FilaResumenCI[]; archivos: ArchivoCI[] } {
  const filas = new Map<string, FilaResumenCI>();
  const archivos = new Map<string, ArchivoCI>();
  for (const l of lineas) {
    const clave = `${l.marca}__${l.curva}__${l.grupo}__${l.temporada}`;
    let f = filas.get(clave);
    if (!f) {
      f = { marca: l.marca, curva: l.curva, grupo: l.grupo, temporada: l.temporada, pedidas: 0, distribuidas: 0, aRepartir: 0, stock: 0 };
      filas.set(clave, f);
    }
    sumar(f, l);
    let a = archivos.get(l.numero);
    if (!a) {
      a = { archivo: l.numero, marca: l.marca, temporada: l.temporada, pedidas: 0, distribuidas: 0, aRepartir: 0, stock: 0 };
      archivos.set(l.numero, a);
    }
    sumar(a, l);
  }
  return {
    filas: [...filas.values()],
    archivos: [...archivos.values()].sort((a, b) => a.archivo.localeCompare(b.archivo)),
  };
}

/* ---------------- Colecciones ---------------- */

const normalizarArticulo = (v: string): string => v.trim().toUpperCase();

/** El SKU entero y cada prefijo cortado en un separador (%, -, _, espacio, ., /). */
export function prefijosDeSku(sku: string): string[] {
  const s = normalizarArticulo(sku);
  const prefijos = [s];
  for (let i = 1; i < s.length; i++) {
    if (/[%\-_ ./]/.test(s[i])) prefijos.push(s.slice(0, i));
  }
  return prefijos;
}

export type ArticuloMaster = { articulo: string; observacion: string };

export function coleccionesDesdeLineas(
  lineas: readonly LineaCI[],
  maestros: readonly ArticuloMaster[],
): { filas: FilaColeccion[]; articulosPorColeccion: Record<string, number> } {
  const coleccionesPorArticulo = new Map<string, string[]>();
  const articulosPorColeccion: Record<string, number> = {};
  for (const m of maestros) {
    const clave = normalizarArticulo(m.articulo);
    const lista = coleccionesPorArticulo.get(clave) ?? [];
    lista.push(m.observacion);
    coleccionesPorArticulo.set(clave, lista);
    articulosPorColeccion[m.observacion] = (articulosPorColeccion[m.observacion] ?? 0) + 1;
  }
  // Artículos que ya traen "%" (artículo + color): el talle va pegado, se comparan con startsWith.
  const conPorcentaje = [...coleccionesPorArticulo.keys()].filter((k) => k.includes("%"));

  const grupos = new Map<string, FilaColeccion>();
  for (const l of lineas) {
    if (!l.sku) continue;
    const colecciones = new Set<string>();
    for (const p of prefijosDeSku(l.sku)) for (const c of coleccionesPorArticulo.get(p) ?? []) colecciones.add(c);
    const sku = normalizarArticulo(l.sku);
    for (const codigo of conPorcentaje) {
      if (sku.startsWith(codigo)) for (const c of coleccionesPorArticulo.get(codigo) ?? []) colecciones.add(c);
    }
    for (const coleccion of colecciones) {
      const clave = `${coleccion}__${l.marca}__${l.curva}__${l.grupo}__${l.temporada}`;
      let f = grupos.get(clave);
      if (!f) {
        f = { coleccion, marca: l.marca, curva: l.curva, grupo: l.grupo, temporada: l.temporada, pedidas: 0, distribuidas: 0, aRepartir: 0, stock: 0 };
        grupos.set(clave, f);
      }
      sumar(f, l);
    }
  }
  return { filas: [...grupos.values()], articulosPorColeccion };
}
