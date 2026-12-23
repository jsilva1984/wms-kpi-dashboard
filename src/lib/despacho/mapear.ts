import { z } from "zod";

import {
  ANIOS_HACIA_ATRAS,
  FilaDespachoClienteSchema,
  FilaDespachoPropioSchema,
  type FilaDespachoCliente,
  type FilaDespachoPropio,
} from "@/schemas/despacho/despacho";

/**
 * Mapeo puro WMS → filas de carga de Pendiente de Despacho (sin I/O; ver mapear.test.ts).
 * Reglas tomadas del Panel Logístico (lib/pendienteDespachoHelpers.ts del original).
 */

/* ---------------- Helpers ---------------- */

/** Texto recortado o null (números y booleanos se pasan a texto). */
function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** Entero (redondeado) o null; "12" y 12 valen igual. */
function entero(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Número de contenedor limpio: sin tags HTML residuales, sin espacios y en mayúsculas. */
export function normalizarNumero(v: unknown): string {
  return String(v ?? "")
    .replace(/<[^>]*>/g, "")
    .trim()
    .toUpperCase();
}

/**
 * Código de cliente: la corrida de dígitos inicial de "250150 - NOMBRE (SUC)" (en Propios los
 * códigos no tienen largo fijo: "1646 - TUCUMAN…"). Si no hay, el `clienteCodigo` del WMS.
 */
export function codigoCliente(clienteWms: unknown, codigoWms?: unknown): string | null {
  const t = texto(clienteWms);
  const m = t ? /^(\d+)\s*-\s*/.exec(t) : null;
  if (m) return m[1];
  const c = texto(codigoWms);
  return c && /^\d+$/.test(c) ? c : null;
}

/** "Fecha desde" de las consultas: hoy AR − ANIOS_HACIA_ATRAS años (YYYY-MM-DD). */
export function fechaDesde(hoyAr: string): string {
  const [a, m, d] = hoyAr.split("-").map(Number);
  const fecha = new Date(Date.UTC(a - ANIOS_HACIA_ATRAS, m - 1, d));
  // 29/02 → 01/03 del año sin bisiesto: da igual para un filtro "desde".
  return fecha.toISOString().slice(0, 10);
}

/* ---------------- CSV de Contenedores (marca) ---------------- */

/** Separa una línea CSV con ";" respetando comillas dobles. */
function celdasCsv(linea: string): string[] {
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

/**
 * CSV de WMS › Contenedores (tipo CI, "CSV Completo") → número normalizado → marca.
 * La marca a veces trae un sufijo después de "|" ("CHEEKY | ORDEN 2233"): se queda con lo anterior.
 * Lanza si faltan las columnas "Numero" o "Marca".
 */
export function marcasDeContenedoresCsv(csv: string): Map<string, string> {
  const lineas = csv
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
  const marcas = new Map<string, string>();
  if (lineas.length === 0) throw new Error("El CSV de contenedores vino vacío.");

  const encabezado = celdasCsv(lineas[0]).map((h) => h.toLowerCase());
  const iNumero = encabezado.indexOf("numero");
  const iMarca = encabezado.indexOf("marca");
  if (iNumero === -1 || iMarca === -1) {
    throw new Error('El CSV de contenedores no tiene las columnas "Numero" y "Marca".');
  }
  for (const linea of lineas.slice(1)) {
    const c = celdasCsv(linea);
    const numero = normalizarNumero(c[iNumero]);
    const marca = (c[iMarca] ?? "").split("|")[0].trim().toUpperCase();
    if (numero && marca) marcas.set(numero, marca);
  }
  return marcas;
}

/* ---------------- Marca por el contenido de la caja (pedido o artículos) ---------------- */

/** Nº de seller del tracking del WMS → marca (`marcas.nombre_wms`). */
export const MARCA_DE_SELLER: Readonly<Record<string, string>> = { "1": "CHEEKY", "2": "CQQTQ", "3": "FLY", "4": "AWADA" };

/** Contenido de una caja (pallet/{numero}/contenido_by_numero_as_dto): solo lo que se usa. */
export const ContenidoCajaSchema = z.array(
  z.object({
    sku: z.string().nullish(),
    tracking_number_colecta: z.string().nullish(),
    unidades: z.number().nullish(),
  }),
);
export type ContenidoCaja = z.infer<typeof ContenidoCajaSchema>;

/** Respuesta de producto/find_by_paginated: solo importa si el master existe en ese seller. */
export const ProductosWmsSchema = z.object({ content: z.array(z.object({ master: z.string().nullish() })) });

/**
 * Marca de una caja según el tracking de su contenido ("B2B-2-2803-WMS0000256135-1" → seller 2 → CQQTQ).
 * Si mezcla marcas, la de más unidades. Null si no lleva pedido o el seller no se conoce.
 */
export function marcaDeContenido(lineas: ContenidoCaja): string | null {
  const unidades = new Map<string, number>();
  for (const l of lineas) {
    const seller = /^(?:REP|B2B)-(\d+)-/.exec(l.tracking_number_colecta?.trim() ?? "")?.[1];
    const marca = seller ? MARCA_DE_SELLER[seller] : undefined;
    if (marca) unidades.set(marca, (unidades.get(marca) ?? 0) + (l.unidades ?? 0));
  }
  return [...unidades].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Master del artículo con más unidades de la caja ("S2700211%70S" → "S2700211"); null si está vacía. */
export function masterPrincipal(lineas: ContenidoCaja): string | null {
  const unidades = new Map<string, number>();
  for (const l of lineas) {
    const master = (l.sku ?? "").split("%")[0].trim();
    if (master) unidades.set(master, (unidades.get(master) ?? 0) + (l.unidades ?? 0));
  }
  return [...unidades].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/* ---------------- Filas del WMS ---------------- */

/** Fila cruda de pallet/find_bandeja_comercial y pallet/find_pre_despacho (solo lo que se usa). */
export const PalletWmsSchema = z.looseObject({
  numero: z.unknown(),
  pedido: z.unknown().optional(),
  cantidad_cajas: z.unknown().optional(),
  unidades: z.unknown().optional(),
  numero_master: z.unknown().optional(),
  tipo: z.unknown().optional(),
  fecha: z.unknown().optional(),
  estadoValor: z.unknown().optional(),
  clienteNombre: z.unknown().optional(),
  clienteCodigo: z.unknown().optional(),
  curva: z.unknown().optional(),
  temporada: z.unknown().optional(),
  fecha_envio_gaci: z.unknown().optional(),
  remito_fecha: z.unknown().optional(),
  remito: z.unknown().optional(),
  ubicacionCodigo: z.unknown().optional(),
  nombre_sector: z.unknown().optional(),
  pedido_repo: z.unknown().optional(),
  estado_repo: z.unknown().optional(),
});
export type PalletWms = z.infer<typeof PalletWmsSchema>;

/** Respuesta de los dos endpoints: array plano de pallets. */
export const PalletsWmsSchema = z.array(PalletWmsSchema);

/** Timestamp del WMS ("2026-12-04T14:38:49.000+00:00") o null si no parsea. */
function instante(v: unknown): string | null {
  const t = texto(v);
  if (!t) return null;
  return Number.isNaN(Date.parse(t)) ? null : t;
}

function comunes(p: PalletWms, marcas: ReadonlyMap<string, string>) {
  const numero = normalizarNumero(p.numero);
  const clienteWms = texto(p.clienteNombre);
  return {
    numero,
    unidades: entero(p.unidades) ?? 0,
    tipo: texto(p.tipo),
    fecha: instante(p.fecha),
    estado: texto(p.estadoValor),
    cliente_wms: clienteWms,
    codigo_cliente: codigoCliente(clienteWms, p.clienteCodigo),
    curva: texto(p.curva),
    ubicacion: texto(p.ubicacionCodigo) ?? texto(p.nombre_sector),
    remito: texto(p.remito),
    marca_wms: marcas.get(numero) ?? null,
  };
}

/** Bandeja comercial → fila de despacho_clientes (null si no tiene número). */
export function aFilaCliente(p: PalletWms, marcas: ReadonlyMap<string, string>): FilaDespachoCliente | null {
  const base = comunes(p, marcas);
  if (!base.numero) return null;
  return FilaDespachoClienteSchema.parse({
    ...base,
    pedido_gaci: texto(p.pedido),
    cant_cajas: entero(p.cantidad_cajas),
    nro_master: texto(p.numero_master),
    temporada: texto(p.temporada),
    fecha_envio_gaci: instante(p.fecha_envio_gaci),
    f_remito: instante(p.remito_fecha),
    ped_repo: texto(p.pedido_repo),
    est_repo: texto(p.estado_repo),
  });
}

/** Pre despacho → fila de despacho_propios (null si no tiene número). */
export function aFilaPropio(p: PalletWms, marcas: ReadonlyMap<string, string>): FilaDespachoPropio | null {
  const base = comunes(p, marcas);
  if (!base.numero) return null;
  return FilaDespachoPropioSchema.parse(base);
}

/* ---------------- Reglas de "pendiente" (las aplica la RPC; acá para tests y control) ---------------- */

const vacio = (v: string | null) => v === null || v.trim() === "";

/** Clientes: con pedido gaci y sin remito. */
export function clientePendiente(f: Pick<FilaDespachoCliente, "pedido_gaci" | "remito">): boolean {
  return !vacio(f.pedido_gaci) && vacio(f.remito);
}

/** Propios: sin remito. */
export function propioPendiente(f: Pick<FilaDespachoPropio, "remito">): boolean {
  return vacio(f.remito);
}
