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
    es_ingreso: z.boolean().nullable().optional(),
    estadoValor: z.string().nullable().optional(),
    ubicacionCodigo: z.string().nullable().optional(),
  })
  .loose();
const PaginaPalletsSchema = z.object({ content: z.array(z.unknown()) }).loose();

export type PtIngreso = Omit<PtDisponible, "disponibles">;

/**
 * `pallet/find_by_paginated?sku=&tipo=PT` → PT marcadas como ingreso (`es_ingreso: true`, columna "Ingreso?"
 * de Contenedores). El prefijo del número también tiene que ser PT: con algunos filtros el WMS devuelve otros
 * tipos con `tipo` = "PT".
 */
export function ptsDeIngreso(json: unknown): PtIngreso[] {
  const pagina = PaginaPalletsSchema.parse(json);
  const out: PtIngreso[] = [];
  for (const crudo of pagina.content) {
    const p = PalletFilaSchema.safeParse(crudo);
    if (!p.success) continue;
    const f = p.data;
    if (f.es_ingreso !== true || !f.numero.toUpperCase().startsWith("PT")) continue;
    out.push({
      palletId: f.palletId,
      numero: f.numero.toUpperCase(),
      estado: f.estadoValor ?? null,
      ubicacion: f.ubicacionCodigo ?? null,
    });
  }
  return out;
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
