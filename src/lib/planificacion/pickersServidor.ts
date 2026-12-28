// Solo servidor: Planeamiento › Asignar pickers. Lee las olas PI_PENDIENTE sin agrupación del WMS (cuenta de
// planificación), calcula los pickers con las reglas puras de pickersReglas.ts y guarda la agrupación ola por ola.
// La autorización final del registro la hace la RPC planificar_pickers_registrar; las lecturas de tablas van con RLS.
//
// ESCRITURA EN EL WMS: solo `asignarOlas`, vía `sesion.escribirJson("picking/agrupacion/guardar", …)` (una vez por ola).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { mensajeDe, recortar } from "@/lib/planificacion/grtEjecucion";
import { ErrorGrt } from "@/lib/planificacion/grtServidor";
import { asignarOla, type DepsPickers } from "@/lib/planificacion/pickersEjecucion";
import {
  FilaPickingWmsSchema,
  RepartoWmsCrudoSchema,
  ResumenWmsSchema,
  calcularOla,
  esDelTablero,
  esOlaAsignable,
  olaBaseDe,
  pisosDeResumen,
  type FilaPickingWms,
} from "@/lib/planificacion/pickersReglas";
import { WmsError, type SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias } from "@/lib/wms/paginar";
import {
  DIAS_OLAS_PENDIENTES,
  EnvioTableroSchema,
  MAX_DIAS_HISTORIAL,
  VENTANA_ANTES_MIN,
  type EnvioTablero,
  ReglaPickersSchema,
  type AsignarPickersBody,
  type AsignarPickersResponse,
  type OlaPickers,
  type OlasPickersResponse,
  type PisoResumen,
  type RegistroAsignacion,
  type ResultadoAsignacion,
} from "@/schemas/planificacion/pickers";

/* ---------------- Lectura del WMS ---------------- */

/** Filas por pedido a picking/find_by (una sola página: si el WMS informa más, se corta con error). */
const LIMITE_FIND_BY = 5000;
/** Resúmenes por piso pedidos a la vez. */
const RESUMENES_EN_PARALELO = 4;

const PaginaPickingSchema = z.looseObject({ content: z.array(z.unknown()), totalElements: z.coerce.number().int().nonnegative().optional() });

/** Filas de la respuesta de find_by: el array directo, `{content, totalElements}` o el primer array de un objeto. */
function filasPickingDe(cuerpo: unknown): FilaPickingWms[] {
  let crudas: unknown[] | null = null;
  let total: number | null = null;
  if (Array.isArray(cuerpo)) crudas = cuerpo;
  else {
    const pagina = PaginaPickingSchema.safeParse(cuerpo);
    if (pagina.success) {
      crudas = pagina.data.content;
      total = pagina.data.totalElements ?? null;
    } else if (cuerpo && typeof cuerpo === "object") {
      crudas = (Object.values(cuerpo).find(Array.isArray) as unknown[] | undefined) ?? null;
    }
  }
  if (crudas === null) throw new WmsError("WMS_ERROR", "picking/find_by devolvió un formato inesperado (sin filas).");
  const filas = z.array(FilaPickingWmsSchema).safeParse(crudas);
  if (!filas.success) {
    throw new WmsError("WMS_ERROR", `picking/find_by devolvió un formato inesperado: ${z.prettifyError(filas.error)}`);
  }
  if (total !== null && filas.data.length < total) {
    throw new WmsError("WMS_ERROR", `picking/find_by: el WMS informó ${total} olas pero llegaron ${filas.data.length}.`);
  }
  return filas.data;
}

/**
 * Olas de picking de `desde` a `hastaExclusiva` (YYYY-MM-DD), sin filtrar. Por defecto, de `hoy - DIAS_OLAS_PENDIENTES`
 * a hoy inclusive (fechas de Argentina).
 */
export async function leerFilasPicking(
  sesion: SesionWms,
  desde: string = fechaHaceDias(DIAS_OLAS_PENDIENTES),
  hastaExclusiva: string = fechaHaceDias(-1),
): Promise<FilaPickingWms[]> {
  // Mismo orden de parámetros que la pantalla del WMS (toma fecha_hh exclusiva).
  const params = new URLSearchParams({
    _dc: String(Date.now()),
    fecha_dd: desde,
    fecha_hh: hastaExclusiva,
    finishing: "false",
    estadoId: "",
    pedido: "",
    page: "1",
    start: "0",
    limit: String(LIMITE_FIND_BY),
  });
  return filasPickingDe(await sesion.getJson("picking/find_by", params));
}

/** Resumen por piso de una ola (POST JSON, pero es una lectura). */
async function leerResumen(sesion: SesionWms, pickingId: number): Promise<PisoResumen[]> {
  const r = ResumenWmsSchema.safeParse(await sesion.escribirJson("picking/agrupacion/resumen", { pickingIds: [pickingId] }));
  if (!r.success) {
    throw new WmsError("WMS_ERROR", `picking/agrupacion/resumen (ola ${pickingId}) devolvió un formato inesperado: ${z.prettifyError(r.error)}`);
  }
  return pisosDeResumen(r.data);
}

/** `fn` sobre `xs` de a `n` a la vez, conservando el orden. */
async function enLotes<T, R>(xs: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = [];
  for (let i = 0; i < xs.length; i += n) salida.push(...(await Promise.all(xs.slice(i, i + n).map(fn))));
  return salida;
}

/**
 * Lo que el tablero mandó al WMS en los últimos días (planes GR&T no AWADA y olas Ecom SU/MU), con la sesión del
 * usuario (la RPC exige planificar_puede_ver).
 */
async function leerEnviosTablero(supabase: SupabaseClient): Promise<EnvioTablero[]> {
  const desde = new Date(Date.now() - (DIAS_OLAS_PENDIENTES + 1) * 86_400_000 - VENTANA_ANTES_MIN * 60_000).toISOString();
  return z.array(EnvioTableroSchema).parse(await llamarRpc(supabase, "planificar_pickers_olas_tablero", { p_desde: desde }));
}

/** ¿Se le asignan pickers? Pendiente, sin agrupación, del tipo que corresponde y planificada en el tablero (no AWADA). */
const esParaAsignar = (fila: FilaPickingWms, envios: readonly EnvioTablero[]) => esOlaAsignable(fila) && esDelTablero(fila, envios);

/** GET: olas PI_PENDIENTE sin agrupación planificadas en el tablero, con el resumen por piso y la regla (no escribe). */
export async function leerOlas(supabase: SupabaseClient, sesionWms: SesionWms): Promise<Pick<OlasPickersResponse, "olas" | "leidoEn">> {
  const leidoEn = new Date().toISOString();
  const [filas, envios] = await Promise.all([leerFilasPicking(sesionWms), leerEnviosTablero(supabase)]);
  const asignables = filas.filter((f) => esParaAsignar(f, envios));
  const unicas = [...new Map(asignables.map((f) => [f.pickingId, f])).values()];
  const olas: OlaPickers[] = await enLotes(unicas, RESUMENES_EN_PARALELO, async (f) =>
    calcularOla(olaBaseDe(f, leidoEn), await leerResumen(sesionWms, f.pickingId)),
  );
  olas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.pickingId - b.pickingId);
  return { olas, leidoEn };
}

/* ---------------- Asignar ---------------- */

/** Deps reales: WMS con la cuenta de planificación y el registro por RPC (con la sesión del usuario). */
function depsWms(supabase: SupabaseClient, sesion: SesionWms): DepsPickers {
  return {
    resumen: (pickingId) => sesion.escribirJson("picking/agrupacion/resumen", { pickingIds: [pickingId] }),
    asignar: (cuerpo) => sesion.escribirJson("picking/agrupacion/asignar", { ...cuerpo }),
    guardar: (cuerpo) => sesion.escribirJson("picking/agrupacion/guardar", { ...cuerpo }),
    releer: async (pickingId) => (await leerFilasPicking(sesion)).find((f) => f.pickingId === pickingId) ?? null,
    registrar: async (registro) => {
      await llamarRpc(supabase, "planificar_pickers_registrar", { p: registro });
    },
  };
}

/**
 * POST: relee el WMS; cada ola del pedido que ya no sea asignable queda "omitida" y el resto se asigna EN SERIE con
 * `asignarOla`. Una falla nunca corta las demás.
 */
export async function asignarOlas(supabase: SupabaseClient, sesionWms: SesionWms, body: AsignarPickersBody): Promise<AsignarPickersResponse> {
  const ahora = new Date().toISOString();
  const [filas, envios] = await Promise.all([leerFilasPicking(sesionWms), leerEnviosTablero(supabase)]);
  const porId = new Map(filas.map((f) => [f.pickingId, f]));
  const deps = depsWms(supabase, sesionWms);
  const resultados: ResultadoAsignacion[] = [];

  for (const entrada of body.olas) {
    const fila = porId.get(entrada.pickingId);
    if (!fila || !esParaAsignar(fila, envios)) {
      const motivo = !fila
        ? "No encontré la ola entre las de los últimos días del WMS: no se asignó."
        : fila.agrupacion_nombre
          ? `La ola ya tiene agrupación (${fila.agrupacion_nombre}): no se asignó.`
          : !esOlaAsignable(fila)
            ? `La ola ya no está pendiente de picking (${fila.estado ?? "sin estado"}): no se asignó.`
            : "La ola no figura como planificada en el tablero (o es AWADA): no se asignó.";
      resultados.push({
        pickingId: entrada.pickingId,
        nombre: fila?.nombre || `Ola ${entrada.pickingId}`,
        estado: "omitida",
        pickers: entrada.pickers,
        agrupacionNombre: fila?.agrupacion_nombre ?? null,
        mensaje: motivo,
        registrada: false,
      });
      continue;
    }
    try {
      // El resumen por piso lo vuelve a pedir asignarOla: acá va la ola sin pisos.
      resultados.push(await asignarOla(deps, entrada, calcularOla(olaBaseDe(fila, ahora), [])));
    } catch (err) {
      // asignarOla no lanza; por las dudas, una excepción no corta el resto.
      resultados.push({
        pickingId: entrada.pickingId,
        nombre: fila.nombre,
        estado: "error",
        pickers: entrada.pickers,
        agrupacionNombre: null,
        mensaje: `Error inesperado (${recortar(mensajeDe(err))}): revisá la ola en el WMS.`,
        registrada: false,
      });
    }
  }
  return { resultados };
}

/* ---------------- Historial ---------------- */

const entero = z.coerce.number().int().min(0);

const PisoRowSchema = z.object({
  piso: z.coerce.number().int(),
  unidades: entero,
  posiciones: entero,
  contenedores: entero,
  pickers_regla: entero,
  pickers_wms: entero.nullable(),
});

const AsignacionRowSchema = z.object({
  id: z.coerce.number().int().positive(),
  fecha: z.string(),
  asignado_en: z.string(),
  asignado_por_email: z.string().nullable(),
  picking_id: z.coerce.number().int().positive(),
  ola_nombre: z.string(),
  agrupacion_nombre: z.string().nullable(),
  regla: ReglaPickersSchema,
  tipo_orden: z.string().nullable(),
  unidades: entero,
  pickers_regla: entero,
  pickers: entero,
  /** Ilegible → [] (es solo informativo). */
  reparto_wms: z.array(RepartoWmsCrudoSchema).catch([]),
  pisos: z.array(PisoRowSchema).nullable(),
});
type AsignacionRow = z.infer<typeof AsignacionRowSchema>;

const COLUMNAS_ASIGNACION =
  "id, fecha, asignado_en, asignado_por_email, picking_id, ola_nombre, agrupacion_nombre, regla, tipo_orden, unidades, pickers_regla, pickers, reparto_wms, " +
  "pisos:planificar_pickers_pisos(piso, unidades, posiciones, contenedores, pickers_regla, pickers_wms)";

const aRegistro = (r: AsignacionRow): RegistroAsignacion => ({
  id: r.id,
  fecha: r.fecha.slice(0, 10),
  asignadoEn: new Date(r.asignado_en).toISOString(),
  asignadoPor: r.asignado_por_email,
  pickingId: r.picking_id,
  olaNombre: r.ola_nombre,
  agrupacionNombre: r.agrupacion_nombre,
  regla: r.regla,
  tipoOrden: r.tipo_orden,
  unidades: r.unidades,
  pickersRegla: r.pickers_regla,
  pickers: r.pickers,
  corregido: r.pickers !== r.pickers_regla,
  pisos: [...(r.pisos ?? [])]
    .sort((a, b) => a.piso - b.piso)
    .map((p) => ({
      piso: p.piso,
      unidades: p.unidades,
      posiciones: p.posiciones,
      contenedores: p.contenedores,
      pickersRegla: p.pickers_regla,
      pickersWms: p.pickers_wms,
    })),
  repartoWms: r.reparto_wms.map((a) => ({ piso: a.piso, pasillo: a.pasillo, unidades: a.unidades, pickerNumero: a.pickerNumero })),
});

/** Días entre dos fechas YYYY-MM-DD, inclusive. */
const diasInclusive = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;

/** Asignaciones registradas de `desde` a `hasta` (inclusive, días de Argentina), más nuevas primero. */
export async function leerHistorial(supabase: SupabaseClient, desde: string, hasta: string): Promise<RegistroAsignacion[]> {
  const dias = diasInclusive(desde, hasta);
  if (!Number.isFinite(dias) || dias < 1) throw new ErrorGrt("INVALIDO", "La fecha desde no puede ser posterior a la fecha hasta.");
  if (dias > MAX_DIAS_HISTORIAL) throw new ErrorGrt("INVALIDO", `El rango puede tener hasta ${MAX_DIAS_HISTORIAL} días.`);

  const filas = await leerPaginado("planificar_pickers_asignaciones", AsignacionRowSchema, (d, h) =>
    supabase
      .from("planificar_pickers_asignaciones")
      .select(COLUMNAS_ASIGNACION)
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("fecha", { ascending: false })
      .order("asignado_en", { ascending: false })
      .order("id", { ascending: false })
      .range(d, h),
  );
  return filas.map(aRegistro);
}
