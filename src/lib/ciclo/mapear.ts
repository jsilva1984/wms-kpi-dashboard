import { z } from "zod";

import { esGrupoContable } from "@/lib/reglas/noecom";
import { TipoCicloSchema, type TipoCiclo } from "@/schemas/ciclo/ciclo";
import type { Mercaderia } from "@/schemas/noecom/noecom";

/**
 * Respuestas crudas del WMS que usa el Ciclo del pedido → filas de `ciclo_guardar`.
 * Los esquemas toman SOLO los campos necesarios: `pedido/{id}/estados` devuelve el registro completo del
 * usuario (incluida su contraseña cifrada), que no se guarda, no se registra en logs ni sale de acá.
 */

const texto = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? null : String(v).trim() || null));
/** Unidades: null del WMS = 0. */
const unidades = z.coerce.number().nullish().transform((v) => Math.round(v ?? 0));
/** Instante del WMS ("2026-12-16T14:00:00.000+00:00"). */
const instante = z.iso.datetime({ offset: true });

/* ---------------- Crudos ---------------- */

export const PedidoTiendaWmsSchema = z.object({
  pedido_id: z.number().int().positive(),
  tracking_pedido: z.string().min(1),
  nro_pedido: z.string().min(1),
  nombre: texto,
  tipo_orden: texto,
  razon_social: texto,
  tienda: texto,
  estado_pedido: z.string().min(1),
  unidades,
  unidades_planificadas: unidades,
  unidades_pickeadas: unidades,
  unidades_separadas: unidades,
  /** Hora local de Argentina: "21/12/2026 12:53:58". */
  fecha_creacion_str: z.string(),
});
export type PedidoTiendaWms = z.infer<typeof PedidoTiendaWmsSchema>;

/** Una fila = pedido × tienda × grupo de artículo. No trae el tracking: se cruza con `clavePedido`. */
export const GrupoTiendaWmsSchema = z.object({
  tipo_orden: texto,
  razon_social: texto,
  nro_pedido: z.string().min(1),
  tienda: texto,
  grupo: texto,
  unidades,
});
export type GrupoTiendaWms = z.infer<typeof GrupoTiendaWmsSchema>;

export const EstadosWmsSchema = z.array(
  z.object({
    pedido_estadoId: z.number(),
    estado_origen: z.object({ valor: z.string() }).nullable(),
    estado_destino: z.object({ valor: z.string() }),
    fecha: instante,
    usuario: z.object({ ssoId: texto }).nullish(),
  }),
);
export type EstadosWms = z.infer<typeof EstadosWmsSchema>;

export const LineasOlaWmsSchema = z.array(
  z.object({
    nombre: texto,
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
    usuario_creacion: texto,
    tracking_number_colecta: texto,
    estado_linea_picking: texto,
    unidades_requeridas: unidades,
    unidades_pickeadas: unidades,
  }),
);
export type LineasOlaWms = z.infer<typeof LineasOlaWmsSchema>;

export const GuiasWmsSchema = z.array(
  z.object({
    despacho_cab_id: z.number().int().positive(),
    guia: z.number().int(),
    tipo: z.string(),
    estado_nombre: z.string(),
    fecha_creacion: instante,
    usuario_creacion_nombre: texto,
    transporte_nombre: texto,
    cajas: unidades,
    unidades,
  }),
);
export type GuiasWms = z.infer<typeof GuiasWmsSchema>;

export const CajasGuiaWmsSchema = z.array(z.object({ caja: texto, remito: texto }));

export const PreDespachoWmsSchema = z.array(z.object({ numero: z.string(), fecha: instante.nullish(), remito: texto }));

export const ContenidoWmsSchema = z.array(z.object({ tracking_number_colecta: texto, unidades }));

/* ---------------- Reglas de mapeo ---------------- */

/** Paquete "REP-1-3352-256891-2" → pedido × tienda "REP-1-3352-256891". Otro formato (Ecom, sin tracking) → null. */
export function trackingPedido(paquete: string | null): string | null {
  return /^((?:REP|B2B)-\d+-\d+-[A-Za-z0-9]+)(?:-\d+)?$/.exec(paquete ?? "")?.[1] ?? null;
}

/** Solo las cajas de pedidos (DP y contenedores PA/PT). CI y GU son carga inicial y remanentes: no llevan pedido. */
export const esCajaDePedido = (numero: string | null): numero is string => /^(DP|PA|PT)\d{1,12}$/.test(numero ?? "");

/** "21/12/2026 12:53:58" (hora de Argentina, UTC-3 todo el año) → ISO con zona. */
export function instanteAr(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(texto.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}-03:00` : null;
}

export function tipoDe(tracking: string): TipoCiclo | null {
  const t = TipoCicloSchema.safeParse(tracking.split("-", 1)[0]);
  return t.success ? t.data : null;
}

/** Identifica un pedido × tienda en las dos grillas de pedidos (una no trae el tracking). */
export const clavePedido = (p: Pick<GrupoTiendaWms, "tipo_orden" | "razon_social" | "nro_pedido" | "tienda">): string =>
  JSON.stringify([p.tipo_orden, p.razon_social, p.nro_pedido, p.tienda]);

/** Pedido × tienda → producto o insumos, según lo que tenga más unidades (empate = producto). */
export function mercaderiaPorPedido(filas: readonly GrupoTiendaWms[]): Map<string, Mercaderia> {
  const saldo = new Map<string, number>();
  for (const f of filas) {
    const clave = clavePedido(f);
    saldo.set(clave, (saldo.get(clave) ?? 0) + (esGrupoContable(f.grupo) ? -f.unidades : f.unidades));
  }
  return new Map([...saldo].map(([clave, s]) => [clave, s > 0 ? "insumos" : "producto"]));
}

export type FilaEstados = {
  tracking: string;
  creado_por: string | null;
  planificado_en: string | null;
  planificado_por: string | null;
  primer_pick_en: string | null;
  primer_pick_por: string | null;
  ultima_sep_en: string | null;
  ultima_sep_por: string | null;
  terminado_en: string | null;
  terminado_por: string | null;
};

const PICKEADA = new Set(["OD_PICKEADA", "OD_PICKEADA_PARCIAL"]);

/**
 * Historial → hitos. El WMS registra la separación como cambios repetidos PICKEADA → PICKEADA:
 * el último es el fin (hasta ahora) de la separación.
 */
export function hitosDe(tracking: string, crudos: EstadosWms): FilaEstados {
  const ev = [...crudos].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha) || a.pedido_estadoId - b.pedido_estadoId);
  const creado = ev.find((e) => e.estado_origen === null);
  const plan = ev.find((e) => e.estado_destino.valor === "OD_PLANIFICADA");
  const pick = ev.find((e) => PICKEADA.has(e.estado_destino.valor));
  const sep = ev.findLast((e) => e.estado_origen !== null && PICKEADA.has(e.estado_origen.valor) && PICKEADA.has(e.estado_destino.valor));
  const fin = ev.findLast((e) => e.estado_destino.valor === "OD_TERMINADO");
  const quien = (e: EstadosWms[number] | undefined) => e?.usuario?.ssoId ?? null;
  return {
    tracking,
    creado_por: quien(creado),
    planificado_en: plan?.fecha ?? null,
    planificado_por: quien(plan),
    primer_pick_en: pick?.fecha ?? null,
    primer_pick_por: quien(pick),
    ultima_sep_en: sep?.fecha ?? null,
    ultima_sep_por: quien(sep),
    terminado_en: fin?.fecha ?? null,
    terminado_por: quien(fin),
  };
}

export type FilaOla = {
  tracking: string;
  nombre: string;
  fecha: string;
  usuario: string | null;
  requeridas: number;
  pickeadas: number;
  pendientes: number;
};

/** Líneas de olas → una fila por pedido × tienda y ola. Pendiente = líneas sin finalizar. */
export function agruparOlas(lineas: LineasOlaWms): FilaOla[] {
  const mapa = new Map<string, FilaOla>();
  for (const l of lineas) {
    const tracking = trackingPedido(l.tracking_number_colecta);
    if (tracking === null || l.nombre === null) continue;
    const clave = `${tracking}|${l.nombre}`;
    const fila = mapa.get(clave) ?? {
      tracking, nombre: l.nombre, fecha: l.fecha.slice(0, 10), usuario: l.usuario_creacion, requeridas: 0, pickeadas: 0, pendientes: 0,
    };
    fila.requeridas += l.unidades_requeridas;
    fila.pickeadas += l.unidades_pickeadas;
    if (l.estado_linea_picking !== "PI_FINALIZADO") fila.pendientes += Math.max(0, l.unidades_requeridas - l.unidades_pickeadas);
    mapa.set(clave, fila);
  }
  return [...mapa.values()];
}

/** Contenido de una caja → unidades por pedido × tienda (vacío si no lleva pedidos). */
export function pedidosDeCaja(lineas: z.infer<typeof ContenidoWmsSchema>): { tracking: string; unidades: number }[] {
  const mapa = new Map<string, number>();
  for (const l of lineas) {
    const tracking = trackingPedido(l.tracking_number_colecta);
    if (tracking !== null) mapa.set(tracking, (mapa.get(tracking) ?? 0) + l.unidades);
  }
  return [...mapa].map(([tracking, u]) => ({ tracking, unidades: u }));
}
