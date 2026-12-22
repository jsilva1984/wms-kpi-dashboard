import { z } from "zod";

import { normalizarSku, type PaDestinoResponse, type PtDisponible } from "@/schemas/precios/precios";

/**
 * Lógica pura de Precios (sin red): agrupar lecturas del escáner y leer las respuestas del WMS.
 * Formas verificadas el 21/12/2026 contra el WMS (PT1616151, PA1598227).
 */

/* ---------------- Lecturas ---------------- */

/**
 * Texto del cuadro (una lectura por línea; también acepta tab, coma o punto y coma) → SKU con la cantidad de
 * veces que se leyó, en el orden de la primera lectura.
 */
export function agruparLecturas(texto: string): { sku: string; cantidad: number }[] {
  const porSku = new Map<string, number>();
  for (const parte of texto.split(/[\r\n\t,;]+/)) {
    const sku = normalizarSku(parte);
    if (sku !== "") porSku.set(sku, (porSku.get(sku) ?? 0) + 1);
  }
  return [...porSku].map(([sku, cantidad]) => ({ sku, cantidad }));
}

/* ---------------- WMS: contenedores de un SKU ---------------- */

const PalletFilaSchema = z
  .object({
    palletId: z.number().int(),
    numero: z.string(),
    tipo: z.string().nullable().optional(),
    fecha: z.string().nullable().optional(),
    estadoValor: z.string().nullable().optional(),
    ubicacionCodigo: z.string().nullable().optional(),
  })
  .loose();
const PaginaPalletsSchema = z.object({ content: z.array(z.unknown()), totalElements: z.number().optional() }).loose();

export type PtDelSku = Omit<PtDisponible, "disponibles">;

/** Página de `pallet/find_by_paginated`: filas crudas y total. */
export function paginaDePallets(json: unknown): { filas: unknown[]; total: number } {
  const pagina = PaginaPalletsSchema.parse(json);
  return { filas: pagina.content, total: pagina.totalElements ?? pagina.content.length };
}

const tiempo = (fecha: string | null): number => {
  const t = fecha === null ? Number.NaN : Date.parse(fecha);
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

/**
 * Filas de `pallet/find_by_paginated?sku=&tipo=PT` → PT que tienen el SKU, de la MÁS NUEVA a la más vieja (fecha
 * del contenedor; a igual fecha, mayor palletId). La marca de ingreso no importa. Solo números que empiezan con
 * PT: con `tipo=PT` el WMS también devuelve contenedores numerados 9000… con `tipo` = "PT".
 */
export function ptsDelSku(filas: readonly unknown[]): PtDelSku[] {
  const out: PtDelSku[] = [];
  const vistos = new Set<number>();
  for (const crudo of filas) {
    const p = PalletFilaSchema.safeParse(crudo);
    if (!p.success) continue;
    const f = p.data;
    if (!f.numero.toUpperCase().startsWith("PT") || vistos.has(f.palletId)) continue;
    vistos.add(f.palletId);
    out.push({
      palletId: f.palletId,
      numero: f.numero.toUpperCase(),
      estado: f.estadoValor ?? null,
      ubicacion: f.ubicacionCodigo ?? null,
      fecha: f.fecha ?? null,
    });
  }
  return out.sort((a, b) => tiempo(b.fecha) - tiempo(a.fecha) || b.palletId - a.palletId);
}

const StockFilaSchema = z
  .object({
    sku: z.string(),
    unidades: z.number().nullable().optional(),
    unidades_planificadas: z.number().nullable().optional(),
  })
  .loose();

/** `pallet/{id}/stock` → unidades disponibles del SKU en ese contenedor (unidades − planificadas, ≥ 0). */
export function disponiblesDeStock(json: unknown, sku: string): number {
  const filas = z.array(z.unknown()).parse(json);
  const buscado = normalizarSku(sku);
  let total = 0;
  for (const crudo of filas) {
    const f = StockFilaSchema.safeParse(crudo);
    if (!f.success || normalizarSku(f.data.sku) !== buscado) continue;
    total += (f.data.unidades ?? 0) - (f.data.unidades_planificadas ?? 0);
  }
  return Math.max(0, Math.floor(total));
}

/* ---------------- WMS: PA de destino ---------------- */

const PalletNumeroSchema = z
  .object({
    palletId: z.number().int(),
    numero: z.string(),
    tipo: z.string().nullable().optional(),
    clienteNombre: z.string().nullable().optional(),
    ubicacionCodigo: z.string().nullable().optional(),
    estadoValor: z.string().nullable().optional(),
  })
  .loose();

/**
 * `pallet/find_by_paginated?numero=` → datos del contenedor de destino, o null si no existe. El filtro por número
 * puede traer otros parecidos: se toma solo el exacto.
 */
export function paDeRespuesta(json: unknown, numero: string): PaDestinoResponse | null {
  const pagina = PaginaPalletsSchema.safeParse(json);
  if (!pagina.success) return null;
  const buscado = numero.toUpperCase();
  const f = pagina.data.content
    .map((c) => PalletNumeroSchema.safeParse(c))
    .find((p) => p.success && p.data.numero.toUpperCase() === buscado)?.data;
  if (!f) return null;
  const tipo = f.tipo ?? null;
  return {
    palletId: f.palletId,
    numero: f.numero.toUpperCase(),
    tipo,
    esPa: tipo === "PA" && f.numero.toUpperCase().startsWith("PA"),
    cliente: f.clienteNombre ?? null,
    ubicacion: f.ubicacionCodigo ?? null,
    estado: f.estadoValor ?? null,
  };
}

/* ---------------- WMS: resultado de transferir ---------------- */

const RespuestaWmsSchema = z
  .object({
    resultado: z.string().nullable().optional(),
    mensajes: z.array(z.unknown()).nullable().optional(),
  })
  .loose();

/**
 * Respuesta de `wms/transferir_sku` → ok / mensaje. Igual que la handheld: sin mensajes = transferencia hecha;
 * con mensajes, vale lo que diga `resultado` (EXITO = ok). `resultado: "ERROR"` nunca es ok.
 */
export function resultadoDeTransferencia(json: unknown): { ok: boolean; mensaje: string | null } {
  const r = RespuestaWmsSchema.safeParse(json);
  if (!r.success) return { ok: false, mensaje: "El WMS respondió algo inesperado." };
  const resultado = (r.data.resultado ?? "").toUpperCase();
  const mensajes = (r.data.mensajes ?? []).map((m) => String(m).trim()).filter((m) => m !== "");
  const mensaje = mensajes.length > 0 ? mensajes.join(", ") : null;
  if (resultado === "ERROR") return { ok: false, mensaje: mensaje ?? "El WMS rechazó la transferencia." };
  if (resultado === "EXITO") return { ok: true, mensaje };
  if (r.data.mensajes != null && mensajes.length === 0) return { ok: true, mensaje: null };
  return { ok: false, mensaje: mensaje ?? "El WMS no confirmó la transferencia." };
}

/** Form de `wms/transferir_sku`, igual al de la handheld (opción 6). */
export function formTransferirSku(item: { pt: string; sku: string; cantidad: number }, pa: string): URLSearchParams {
  return new URLSearchParams({
    pallet: item.pt,
    sku: normalizarSku(item.sku),
    cantidades: String(item.cantidad),
    palletDestino: pa,
  });
}
