// Solo servidor: lecturas del WMS para Planeamiento (Planificar pedidos No Ecom y Olas Ecom).
// Siempre con la cuenta "planificacion" (usuario personal), nunca con la del tablero.

import { z } from "zod";

import { FILTROS_ECOM } from "@/lib/ingesta/mappers";
import { abrirSesionWms, type SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias, pedirTodo } from "@/lib/wms/paginar";

/** Sectores y pickers fijos de los circuitos del Panel (doc §12.7 y §12.9). */
export const SECTOR_ECOM = "N2_ALMACEN";
export const SECTOR_AWADA = "N3_ALMACEN";
export const PICKER_ECOM = "AGUERRERO";
export const PICKER_AWADA = "APANARO";

export const abrirSesionPlanificacion = (): Promise<SesionWms> => abrirSesionWms("planificacion");

/** Filas de una respuesta del WMS: el array directo o el primer array de un objeto (`content`, `data`…). */
function filasDe(cuerpo: unknown): Record<string, unknown>[] {
  if (Array.isArray(cuerpo)) return cuerpo as Record<string, unknown>[];
  if (cuerpo && typeof cuerpo === "object") {
    const arr = Object.values(cuerpo).find(Array.isArray);
    if (arr) return arr as Record<string, unknown>[];
  }
  return [];
}

const SectorSchema = z.looseObject({ sector_id: z.coerce.number().int(), nombre: z.string() });
const UsuarioSchema = z.looseObject({ id: z.coerce.number().int(), ssoId: z.string().nullish() });

export type SectorWms = { id: number; nombre: string };

/** Sectores del combo "Sector" de la ventana de planificación. */
export async function leerSectores(sesion: SesionWms): Promise<SectorWms[]> {
  const filas = filasDe(await sesion.getJson("almacen/sectores_disponibles", new URLSearchParams()));
  return filas.flatMap((f) => {
    const s = SectorSchema.safeParse(f);
    return s.success ? [{ id: s.data.sector_id, nombre: s.data.nombre.trim() }] : [];
  });
}

/** Sectores que precarga la ventana (los que sugiere el WMS cuando el plan no elige uno). */
export async function leerSectoresSugeridos(sesion: SesionWms): Promise<number[]> {
  const cuerpo = await sesion.getJson("almacen/sectores_prioridad_picking", new URLSearchParams());
  const valor = cuerpo && typeof cuerpo === "object" ? (cuerpo as Record<string, unknown>).sector_id : undefined;
  const lista: unknown[] = Array.isArray(valor) ? valor : valor == null ? [] : [valor];
  return lista.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

/** id interno de los usuarios buscados por ssoId (lista completa del WMS: lenta, ~300 KB). */
export async function leerIdsDeUsuarios(
  sesion: SesionWms,
  ssoIds: readonly string[],
): Promise<{ total: number; ids: Record<string, number | null> }> {
  const filas = filasDe(await sesion.getJson("usuario/find_all", new URLSearchParams()));
  const porSso = new Map<string, number>();
  for (const f of filas) {
    const u = UsuarioSchema.safeParse(f);
    if (u.success && u.data.ssoId) porSso.set(u.data.ssoId.trim().toUpperCase(), u.data.id);
  }
  return { total: filas.length, ids: Object.fromEntries(ssoIds.map((s) => [s, porSso.get(s.toUpperCase()) ?? null])) };
}

/* ---------------- Verificación (F0) ---------------- */

const DIAS_VERIFICACION = 60;

async function medir<T>(fn: () => Promise<T>): Promise<{ ms: number; valor: T }> {
  const t = Date.now();
  const valor = await fn();
  return { ms: Date.now() - t, valor };
}

const tieneCampo = (filas: Record<string, unknown>[], campo: string) =>
  filas.some((f) => f[campo] !== undefined && f[campo] !== null && f[campo] !== "");

/**
 * Entra al WMS con la cuenta de planificación y hace solo LECTURAS: sectores, pickers,
 * líneas B2B de GR&T y pedidos Ecom pendientes. No escribe nada.
 */
export async function verificarPlanificacion() {
  const login = await medir(abrirSesionPlanificacion);
  const sesion = login.valor;
  const desde = fechaHaceDias(DIAS_VERIFICACION);

  const [sectores, sugeridos, usuarios, b2b, ecom] = await Promise.all([
    medir(() => leerSectores(sesion)),
    medir(() => leerSectoresSugeridos(sesion)),
    medir(() => leerIdsDeUsuarios(sesion, [PICKER_ECOM, PICKER_AWADA])),
    medir(() => pedirTodo(sesion, "pedido/find_resumen_grupo_tienda_by", desde, { tipo_orden: "B2B" })),
    medir(() => pedirTodo(sesion, "pedido/find_by", desde, { ...FILTROS_ECOM, pendientes_picking: "1" })),
  ]);

  const b2bPend = b2b.valor.filter((f) => String(f.estado_pedido ?? "").trim() === "OD_PENDIENTE");
  const ecomPend = ecom.valor.filter((f) => String(f.estado_pedido ?? "").trim() === "OD_PENDIENTE");
  const idSector = (nombre: string) => sectores.valor.find((s) => s.nombre === nombre)?.id ?? null;

  return {
    usuarioWms: process.env.WMS_PLANIF_USER?.trim() ?? null,
    desde,
    loginMs: login.ms,
    sectores: {
      ms: sectores.ms,
      total: sectores.valor.length,
      [SECTOR_ECOM]: idSector(SECTOR_ECOM),
      [SECTOR_AWADA]: idSector(SECTOR_AWADA),
      sugeridos: sugeridos.valor,
    },
    pickers: { ms: usuarios.ms, usuarios: usuarios.valor.total, ...usuarios.valor.ids },
    grtB2b: {
      ms: b2b.ms,
      filas: b2b.valor.length,
      pendientes: b2bPend.length,
      conRetira: tieneCampo(b2bPend, "retira_cliente"),
      conPuntoPicking: tieneCampo(b2bPend, "punto_picking"),
    },
    ecom: {
      ms: ecom.ms,
      filas: ecom.valor.length,
      pendientes: ecomPend.length,
      campos: Object.fromEntries(
        ["paquete_id", "canal", "es_sameday", "mod_ecom", "sector", "fecha_creacion_str", "razon_social", "unidades"].map(
          (c) => [c, tieneCampo(ecomPend, c)],
        ),
      ),
    },
  };
}
