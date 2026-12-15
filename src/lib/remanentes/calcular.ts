import { z } from "zod";

import { stockValido } from "@/lib/carga-inicial/calcular";
import { MARCA_DE_TOKEN, TEMPORADA_DE_TOKEN, type FilaResumenRem } from "@/schemas/remanentes/remanentes";

/**
 * Lógica pura de Status Remanentes (sin I/O; ver calcular.test.ts). Réplica de
 * lib/remanentesHelpers.ts y /api/remanentes/detalle del Panel Logístico.
 */

/** Tokens del nombre: CQ/CHK/AW = marca (gana el último), VER/INV = temporada, REMA = es remanente. */
export function parseNumeroRemanente(numero: string): { marca: string; temporada: string; esRemanente: boolean } {
  let marca = "SIN MARCA";
  let temporada = "SIN TEMPORADA";
  let esRemanente = false;
  for (const t of numero.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)) {
    if (MARCA_DE_TOKEN[t]) marca = MARCA_DE_TOKEN[t];
    if (TEMPORADA_DE_TOKEN[t]) temporada = TEMPORADA_DE_TOKEN[t];
    if (t === "REMA") esRemanente = true;
  }
  return { marca, temporada, esRemanente };
}

/** Mismo nombre aunque cambien mayúsculas o espacios. */
export function normalizarNombreArchivo(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ").toLowerCase();
}

export function esArchivoRemanente(numero: string, manuales: ReadonlySet<string>): boolean {
  return parseNumeroRemanente(numero).esRemanente || manuales.has(normalizarNombreArchivo(numero));
}

/** Pedidos del WMS a leer: los que tienen REMA o están en los manuales; y los manuales que no aparecen. */
export function pedidosRemanentes(
  numerosWms: readonly string[],
  manuales: readonly string[],
): { pedidos: string[]; manualesNoEncontrados: string[] } {
  const set = new Set(manuales.map(normalizarNombreArchivo));
  const pedidos = [...new Set(numerosWms.map((n) => n.trim()).filter((n) => n !== "" && esArchivoRemanente(n, set)))].sort();
  const enWms = new Set(numerosWms.map(normalizarNombreArchivo));
  return { pedidos, manualesNoEncontrados: manuales.filter((m) => !enWms.has(normalizarNombreArchivo(m))) };
}

/* ---------------- Líneas (RPC remanentes_lineas) ---------------- */

export const LineasRemRpcSchema = z.object({
  numeros: z.array(z.string()),
  grupos: z.array(z.string()),
  /** [iNumero, iGrupo, sku, pedidas, distribuidas, pendientes, stock_total], en orden de inserción. */
  filas: z.array(
    z.tuple([z.number().int(), z.number().int(), z.string().nullable(), z.number(), z.number(), z.number(), z.number()]),
  ),
  manuales: z.array(z.string()),
  ocultos: z.array(z.string()),
});
export type LineasRemRpc = z.infer<typeof LineasRemRpcSchema>;

/**
 * Agregado por marca · archivo · grupo · temporada con las reglas del Panel: solo archivos
 * remanentes y stock deduplicado por SKU (primera aparición entre filas remanentes).
 */
export function resumenRemanentes(rpc: LineasRemRpc): FilaResumenRem[] {
  const manuales = new Set(rpc.manuales.map(normalizarNombreArchivo));
  const info = rpc.numeros.map((n) => ({ ...parseNumeroRemanente(n), cuenta: esArchivoRemanente(n, manuales) }));

  // stockReal por SKU: primera aparición entre filas remanentes (para que un archivo no-REMA no "robe" el stock).
  const stockReal = new Map<string, number>();
  for (const [iN, , sku, , , , stockTotal] of rpc.filas) {
    if (!info[iN].cuenta || !sku) continue;
    const clave = sku.trim().toUpperCase();
    if (!stockReal.has(clave)) stockReal.set(clave, stockValido(stockTotal));
  }

  const vistos = new Set<string>();
  const filas = new Map<string, FilaResumenRem>();
  for (const [iN, iG, sku, pedidas, distribuidas, pendientes, stockTotal] of rpc.filas) {
    const i = info[iN];
    if (!i.cuenta) continue;
    const archivo = rpc.numeros[iN];
    const grupo = rpc.grupos[iG].trim() || "SIN GRUPO";
    const clave = sku ? sku.trim().toUpperCase() : null;
    const real = clave ? (stockReal.get(clave) ?? 0) : stockValido(stockTotal);
    let stock = real;
    if (clave) {
      stock = vistos.has(clave) ? 0 : real;
      vistos.add(clave);
    }
    const k = `${i.marca}__${archivo}__${grupo}__${i.temporada}`;
    let f = filas.get(k);
    if (!f) {
      f = { marca: i.marca, archivo, grupo, temporada: i.temporada, pedidas: 0, distribuidas: 0, aRepartir: 0, stock: 0 };
      filas.set(k, f);
    }
    f.pedidas += pedidas;
    f.distribuidas += distribuidas;
    f.aRepartir += Math.min(pendientes, real);
    f.stock += stock;
  }
  return [...filas.values()];
}
