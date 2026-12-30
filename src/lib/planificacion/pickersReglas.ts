// Planeamiento › Asignar pickers: reglas puras (sin red ni base) y schemas de las respuestas crudas del WMS.
// Contrato: src/schemas/planificacion/pickers.ts (ver su cabecera: endpoints verificados y reglas del usuario).

import { z } from "zod";

import { conLetra, conPend } from "@/lib/planificacion/grtReglas";
import {
  ESTADO_OLA_PENDIENTE,
  MAX_PICKERS_POR_OLA,
  MODALIDADES_ECOM_PICKERS,
  TIPOS_ORDEN_NO_ECOM,
  UNIDADES_POR_PICKER,
  UNIDADES_POR_PICKER_CAL_PERF_PISO_3,
  UNIDADES_POR_PICKER_ECOM,
  VENTANA_ANTES_MIN,
  VENTANA_DESPUES_MIN,
  type EnvioTablero,
  type OlaPickers,
  type PickersPiso,
  type PisoResumen,
  type ReglaPickers,
  type RepartoWms,
} from "@/schemas/planificacion/pickers";

/* ---------------- Schemas de las respuestas crudas del WMS ---------------- */

/** Entero ≥ 0 tolerante: null/undefined → 0, "12" → 12. */
const enteroWms = z.preprocess((v) => (v === null || v === undefined || v === "" ? 0 : v), z.coerce.number().int().min(0));
/** Entero tolerante (puede ser negativo, p. ej. un piso raro). */
const enteroLibreWms = z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.coerce.number().int());
/** Texto tolerante: null/undefined → null; números → string; recortado. */
const textoWms = z.preprocess(
  (v) => (v === null || v === undefined ? null : typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : v),
  z.string().nullable(),
);

/** Una fila de GET picking/find_by (solo los campos que se usan; el resto pasa sin validar). */
export const FilaPickingWmsSchema = z.looseObject({
  pickingId: z.coerce.number().int().positive(),
  nombre: textoWms.transform((v) => v ?? ""),
  estado: textoWms,
  tipo: textoWms,
  tipo_orden: textoWms,
  /** Formato del WMS no garantizado: se normaliza con `fechaIsoDe`. */
  fecha: z.unknown().optional(),
  pedidos: enteroWms,
  unidades_requeridas: enteroWms,
  agrupacion_nombre: textoWms.optional().transform((v) => v ?? null),
  /** Modalidad Ecom: SM / SU / MU (las No Ecom también traen "SM"). */
  mod_ecom: textoWms.optional().transform((v) => v ?? null),
});
export type FilaPickingWms = z.infer<typeof FilaPickingWmsSchema>;

/** Una fila de POST picking/agrupacion/resumen. */
export const PisoResumenWmsSchema = z.looseObject({
  piso: enteroLibreWms,
  unidades: enteroWms,
  posiciones: enteroWms,
  contenedores: enteroWms,
});
export const ResumenWmsSchema = z.array(PisoResumenWmsSchema);

/** Mensajes del WMS: strings u objetos sueltos → strings. */
const MensajesWmsSchema = z
  .array(z.unknown())
  .nullish()
  .transform((xs) => (xs ?? []).map((m) => (typeof m === "string" ? m : JSON.stringify(m))));

export const RepartoWmsCrudoSchema = z.looseObject({
  piso: enteroLibreWms,
  pasillo: z.preprocess((v) => (v === null || v === undefined || v === "" ? null : v), z.coerce.number().int().nullable()),
  unidades: enteroWms,
  pickerNumero: enteroLibreWms,
});

/** Respuesta de POST picking/agrupacion/asignar. */
export const RespuestaAsignarWmsSchema = z.looseObject({
  resultado: textoWms,
  mensajes: MensajesWmsSchema,
  asignaciones: z
    .array(RepartoWmsCrudoSchema)
    .nullish()
    .transform((xs): RepartoWms[] => (xs ?? []).map((a) => ({ piso: a.piso, pasillo: a.pasillo, unidades: a.unidades, pickerNumero: a.pickerNumero }))),
});
export type RespuestaAsignarWms = z.infer<typeof RespuestaAsignarWmsSchema>;

/** Respuesta de POST picking/agrupacion/guardar. */
export const RespuestaGuardarWmsSchema = z.looseObject({
  resultado: textoWms,
  mensajes: MensajesWmsSchema,
});
export type RespuestaGuardarWms = z.infer<typeof RespuestaGuardarWmsSchema>;

/** Cuerpo de asignar y guardar (el mismo para los dos). */
export type CuerpoAgrupacion = {
  pickingIds: [number];
  nombre: string;
  cantidadPickers: number;
  estaciones: null;
  posiciones: null;
};

export const cuerpoAgrupacion = (pickingId: number, nombre: string, cantidadPickers: number): CuerpoAgrupacion => ({
  pickingIds: [pickingId],
  nombre,
  cantidadPickers,
  estaciones: null,
  posiciones: null,
});

/** Mensajes del WMS legibles (sin HTML ni "@" iniciales), separados por " · ". */
export function textoMensajes(mensajes: readonly string[]): string {
  return mensajes
    .map((m) => m.replace(/<[^>]*>/g, " ").replace(/^\s*@/, "").replace(/\s+/g, " ").trim())
    .filter((m) => m !== "")
    .join(" · ");
}

/* ---------------- Nombre y regla ---------------- */

/** Nombre de la agrupación: el de la ola sin el prefijo "NNNNNN-" ("128266-RETIRA CQ" → "RETIRA CQ"). */
export function nombreAgrupacionDe(nombreWms: string): string {
  return nombreWms.replace(/^\s*\d+-/, "").trim();
}

const PALABRA_CAL_PERF = /(^|\s)C\/P(\s|$)/i;

/**
 * "ecom" si la ola es Ecom; si no, "cal_perf" si el nombre (sin prefijo) tiene "C/P" como palabra (así lo genera
 * Planificar pedidos) y "resto" en los demás casos.
 */
export function reglaDe(nombreWms: string, tipoOrden?: string | null): ReglaPickers {
  if ((tipoOrden ?? "").trim().toUpperCase() === "ECOM") return "ecom";
  return PALABRA_CAL_PERF.test(nombreAgrupacionDe(nombreWms)) ? "cal_perf" : "resto";
}

/* ---------------- Cálculo de pickers ---------------- */

/** Pickers de un piso según la regla (siempre hacia arriba; 0 unidades → 0). */
function pickersDelPiso(regla: ReglaPickers, piso: number, unidades: number): number {
  if (unidades <= 0) return 0;
  if (regla === "ecom") return Math.ceil(unidades / UNIDADES_POR_PICKER_ECOM);
  if (regla === "cal_perf") {
    if (piso === 1) return 1;
    if (piso === 3) return Math.ceil(unidades / UNIDADES_POR_PICKER_CAL_PERF_PISO_3);
  }
  return Math.ceil(unidades / UNIDADES_POR_PICKER);
}

/** Pickers por piso según la regla, en el orden de `pisos` (sin tope). */
export function pickersPorPiso(regla: ReglaPickers, pisos: readonly Pick<PisoResumen, "piso" | "unidades">[]): PickersPiso[] {
  return pisos.map((p) => ({ piso: p.piso, pickers: pickersDelPiso(regla, p.piso, p.unidades) }));
}

/** Tope por ola: al menos 1, como máximo MAX_PICKERS_POR_OLA. */
export const conTope = (pickers: number): number => Math.min(MAX_PICKERS_POR_OLA, Math.max(1, pickers));

/** Datos de la ola leídos de picking/find_by, ya normalizados. */
export type OlaBase = {
  pickingId: number;
  nombre: string;
  tipoOrden: string;
  /** ISO con offset. */
  fecha: string;
  pedidos: number;
  /** unidades_requeridas de find_by (se usa si el resumen no trae pisos). */
  unidades: number;
};

/**
 * Arma la ola con el cálculo de la regla. Las unidades son la suma del resumen por piso (si no hay pisos, las de
 * find_by). pickersSinTope = suma de los pisos; pickers = entre 1 y MAX_PICKERS_POR_OLA.
 */
export function calcularOla(base: OlaBase, pisos: readonly PisoResumen[]): OlaPickers {
  const regla = reglaDe(base.nombre, base.tipoOrden);
  const ordenados = [...pisos].sort((a, b) => a.piso - b.piso);
  const porPiso = pickersPorPiso(regla, ordenados);
  const pickersSinTope = porPiso.reduce((s, p) => s + p.pickers, 0);
  const unidades = ordenados.length > 0 ? ordenados.reduce((s, p) => s + p.unidades, 0) : base.unidades;
  return {
    pickingId: base.pickingId,
    nombre: base.nombre,
    nombreAgrupacion: nombreAgrupacionDe(base.nombre) || base.nombre.trim() || `Ola ${base.pickingId}`,
    tipoOrden: base.tipoOrden,
    fecha: base.fecha,
    pedidos: base.pedidos,
    unidades,
    regla,
    pisos: ordenados.map((p) => ({ piso: p.piso, unidades: p.unidades, posiciones: p.posiciones, contenedores: p.contenedores })),
    pickersPorPiso: porPiso,
    pickersSinTope,
    pickers: conTope(pickersSinTope),
  };
}

/** Piso → cantidad de pickers distintos (pickerNumero) que el WMS puso en ese piso. */
export function pickersWmsPorPiso(reparto: readonly RepartoWms[]): Map<number, number> {
  const porPiso = new Map<number, Set<number>>();
  for (const a of reparto) {
    const set = porPiso.get(a.piso) ?? new Set<number>();
    set.add(a.pickerNumero);
    porPiso.set(a.piso, set);
  }
  return new Map([...porPiso].map(([piso, set]) => [piso, set.size]));
}

/**
 * Ola PI_PENDIENTE, tipo OLA, sin agrupación y No Ecom (REP/B2B) o Ecom SU/MU (las Ecom SM no).
 * Que sea del tablero (y no AWADA) lo decide `esDelTablero`.
 */
export function esOlaAsignable(
  fila: Pick<FilaPickingWms, "estado" | "tipo" | "tipo_orden" | "agrupacion_nombre"> & { mod_ecom?: string | null },
): boolean {
  const tipoOrden = (fila.tipo_orden ?? "").trim().toUpperCase();
  const modalidad = (fila.mod_ecom ?? "").trim().toUpperCase();
  const tipoOk =
    (TIPOS_ORDEN_NO_ECOM as readonly string[]).includes(tipoOrden) ||
    (tipoOrden === "ECOM" && (MODALIDADES_ECOM_PICKERS as readonly string[]).includes(modalidad));
  return (
    (fila.estado ?? "").trim().toUpperCase() === ESTADO_OLA_PENDIENTE &&
    (fila.tipo ?? "").trim().toUpperCase() === "OLA" &&
    tipoOk &&
    (fila.agrupacion_nombre ?? "").trim() === ""
  );
}

const LETRAS_OLA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const normal = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

/**
 * ¿El nombre de la ola (sin prefijo) es el del envío, o el mismo con su letra A, B… (ola partida)? Las del modo
 * Pickeados salen al WMS terminadas en " PEND", que el plan no guarda en su nombre (ver `nombreDeOla`).
 */
function mismoNombre(olaSinPrefijo: string, nombreEnvio: string): boolean {
  const ola = normal(olaSinPrefijo);
  const envio = nombreEnvio.trim();
  if (envio === "") return false;
  return [envio, ...[...LETRAS_OLA].map((l) => conLetra(envio, l))].some((n) => normal(n) === ola || normal(conPend(n)) === ola);
}

/**
 * ¿La ola la planificó el tablero? El WMS no guarda quién la creó: se reconoce por nombre (el del plan / ola Ecom o
 * con su letra) y por la hora de creación, entre VENTANA_ANTES_MIN antes del inicio-fin del envío y
 * VENTANA_DESPUES_MIN después del fin. Los envíos ya vienen sin AWADA y, en Ecom, solo SU/MU.
 */
export function esDelTablero(fila: Pick<FilaPickingWms, "nombre" | "fecha">, envios: readonly EnvioTablero[]): boolean {
  const iso = fechaIsoDe(fila.fecha);
  if (iso === null) return false;
  const t = Date.parse(iso);
  const nombre = nombreAgrupacionDe(fila.nombre);
  return envios.some((e) => {
    const desde = Date.parse(e.desde);
    const hasta = Date.parse(e.hasta);
    if (!Number.isFinite(desde) || !Number.isFinite(hasta)) return false;
    const dentro = t >= Math.min(desde, hasta) - VENTANA_ANTES_MIN * 60_000 && t <= Math.max(desde, hasta) + VENTANA_DESPUES_MIN * 60_000;
    return dentro && e.nombres.some((n) => mismoNombre(nombre, n));
  });
}

/* ---------------- Fechas del WMS ---------------- */

/** Offset fijo de Argentina (sin horario de verano). */
const OFFSET_AR = "-03:00";

/**
 * Fecha del WMS → ISO UTC. Acepta epoch en ms, ISO con offset, "YYYY-MM-DD[ HH:mm[:ss]]" y "dd/MM/yyyy[ HH:mm[:ss]]"
 * (estos dos sin zona = hora de Argentina). null si no se entiende.
 */
export function fechaIsoDe(valor: unknown): string | null {
  const desde = (d: Date) => (Number.isNaN(d.getTime()) ? null : d.toISOString());
  if (typeof valor === "number" && Number.isFinite(valor)) return desde(new Date(valor));
  if (typeof valor !== "string") return null;
  const v = valor.trim();
  if (v === "") return null;
  if (/^\d{10,}$/.test(v)) return desde(new Date(Number(v)));
  const hora = (h?: string, mi?: string, s?: string) => `${h ?? "00"}:${mi ?? "00"}:${s ?? "00"}`;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/.exec(v);
  if (m) return desde(new Date(`${m[1]}-${m[2]}-${m[3]}T${hora(m[4], m[5], m[6])}${OFFSET_AR}`));
  m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(v);
  if (m) return desde(new Date(`${m[3]}-${m[2]}-${m[1]}T${hora(m[4], m[5], m[6])}${OFFSET_AR}`));
  return desde(new Date(v));
}

/** Base de la ola desde una fila de find_by. Sin fecha legible usa `ahoraIso` (para no esconder la ola). */
export function olaBaseDe(fila: FilaPickingWms, ahoraIso: string): OlaBase {
  return {
    pickingId: fila.pickingId,
    nombre: fila.nombre,
    tipoOrden: (fila.tipo_orden ?? "").trim().toUpperCase(),
    fecha: fechaIsoDe(fila.fecha) ?? ahoraIso,
    pedidos: fila.pedidos,
    unidades: fila.unidades_requeridas,
  };
}

/** Pisos del resumen ya validados (contrato). */
export function pisosDeResumen(filas: z.infer<typeof ResumenWmsSchema>): PisoResumen[] {
  return filas.map((f) => ({ piso: f.piso, unidades: f.unidades, posiciones: f.posiciones, contenedores: f.contenedores }));
}
