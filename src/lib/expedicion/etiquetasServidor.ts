// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  ErrorEtiquetasSchema,
  MAX_HISTORIAL,
  type EtiquetasResponse,
  type LoteEtiquetas,
  type ResultadoLoteBody,
} from "@/schemas/expedicion/etiquetas";

/**
 * Lógica de servidor de Expedición › Etiquetas (contrato src/schemas/expedicion/etiquetas.ts,
 * migración supabase/migrations/20261218210000_expedicion_etiquetas.sql).
 *  - Lecturas con el cliente del usuario (RLS: `tiene_permiso_alguna('expedicion.etiquetas')`, admin incluido).
 *  - Escrituras SOLO vía RPC `expedicion_reservar_etiquetas` / `expedicion_resultado_etiquetas`.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;
const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

export const PERMISO_ETIQUETAS = "expedicion.etiquetas" as const;

/** Códigos de Postgres que levantan las RPC. */
const PG_SIN_PRIVILEGIO = "42501";
const PG_DATOS_INVALIDOS = "22023";
const PG_NO_ENCONTRADO = "P0002";

const COLUMNAS_LOTE =
  "id, desde, hasta, cantidad, estado, impresora, mensaje, reimpresiones, creado_por_email, creado_en, actualizado_en";

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorEtiquetasSchema>;
type CodigoError = CuerpoError["error"];

/** Error esperado (de permiso, datos o inexistencia) que la ruta traduce a 403/400/404. */
export class ErrorEtiquetas extends Error {
  readonly codigo: Exclude<CodigoError, "NO_AUTENTICADO" | "ERROR">;

  constructor(codigo: Exclude<CodigoError, "NO_AUTENTICADO" | "ERROR">, mensaje: string) {
    super(mensaje);
    this.name = "ErrorEtiquetas";
    this.codigo = codigo;
  }
}

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  ERROR: 500,
};

/** Respuesta de error `{ error, mensaje }` (ErrorEtiquetasSchema), sin caché. */
export function responderErrorEtiquetas(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>({ error, mensaje }, { status: STATUS[error], headers: SIN_CACHE });
}

export const sinPermisoEtiquetas = (): Response =>
  responderErrorEtiquetas("SIN_PERMISO", "No tenés permiso para imprimir etiquetas de Expedición.");

/** Convierte cualquier excepción en la respuesta de error del contrato (inesperadas → 500 ERROR, logueadas). */
export function responderExcepcion(contexto: string, err: unknown): Response {
  if (err instanceof ErrorEtiquetas) return responderErrorEtiquetas(err.codigo, err.message);
  console.error(`[expedicion] ${contexto}:`, err);
  return responderErrorEtiquetas("ERROR", MENSAJE_INTERNO);
}

/** Valida la respuesta con el schema del contrato; fuera de contrato → 500 ERROR. */
export function responderValidado<S extends z.ZodType>(contexto: string, schema: S, cuerpo: z.input<S>): Response {
  const r = schema.safeParse(cuerpo);
  if (!r.success) {
    console.error(`[expedicion] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(r.error));
    return responderErrorEtiquetas("ERROR", "Los datos leídos no cumplen el contrato esperado.");
  }
  return NextResponse.json(r.data, { status: 200, headers: SIN_CACHE });
}

/** Body JSON validado con `schema`; inválido → 400 INVALIDO con el primer mensaje de Zod. */
export async function leerCuerpo<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; valor: z.output<S> } | { ok: false; respuesta: Response }> {
  let json: unknown;
  try {
    json = (await req.json()) as unknown;
  } catch {
    return { ok: false, respuesta: responderErrorEtiquetas("INVALIDO", "El cuerpo no es JSON válido.") };
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    return { ok: false, respuesta: responderErrorEtiquetas("INVALIDO", r.error.issues[0]?.message ?? "Datos inválidos.") };
  }
  return { ok: true, valor: r.data };
}

/** Id de lote de la URL (entero positivo) o null. */
export function idLoteDe(valor: string): number | null {
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/* ---------------- Permisos ---------------- */

/** Admin o `expedicion.etiquetas` en alguna marca (mismo criterio que `tiene_permiso_alguna` en SQL). */
export const puedeImprimirEtiquetas = (sesion: Sesion): boolean => sesion.esAdmin || puede(sesion, PERMISO_ETIQUETAS);

/* ---------------- Filas crudas (snake_case) ---------------- */

const FilaLoteSchema = z.object({
  id: z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]),
  desde: z.number().int(),
  hasta: z.number().int(),
  cantidad: z.number().int(),
  estado: z.string(),
  impresora: z.string().nullable(),
  mensaje: z.string().nullable(),
  reimpresiones: z.number().int(),
  creado_por_email: z.string().nullable(),
  creado_en: z.string(),
  actualizado_en: z.string(),
});
type FilaLote = z.infer<typeof FilaLoteSchema>;

const FilaContadorSchema = z.object({ ultimo_numero: z.number().int() });

/** La RPC de reserva devuelve un bigint (número en JSON; por las dudas también string). */
const IdLoteRpcSchema = z.union([z.number().int().positive(), z.string().regex(/^\d+$/).transform(Number)]);

/** timestamptz de PostgREST → ISO con Z (lo acepta `z.iso.datetime({ offset: true })`). */
function iso(v: string): string {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`Fecha inválida en expedicion_etiquetas_lotes: ${v}`);
  return d.toISOString();
}

/** Fila → `LoteEtiquetas`. El estado se valida después con el contrato al responder. */
function aLote(f: FilaLote): LoteEtiquetas {
  return {
    id: f.id,
    desde: f.desde,
    hasta: f.hasta,
    cantidad: f.cantidad,
    estado: f.estado as LoteEtiquetas["estado"],
    impresora: f.impresora,
    mensaje: f.mensaje,
    reimpresiones: f.reimpresiones,
    creadoPor: f.creado_por_email,
    creadoEn: iso(f.creado_en),
    actualizadoEn: iso(f.actualizado_en),
  };
}

const errorDb = (donde: string, e: { message: string; code?: string }) =>
  new Error(`${donde}: ${e.message}${e.code ? ` (${e.code})` : ""}`);

/** Traduce el error de una RPC (42501/22023/P0002) a `ErrorEtiquetas`; cualquier otro → Error genérico. */
function errorRpc(rpc: string, e: { message: string; code?: string; details?: string | null }, porDefecto: string): Error {
  const detalle = e.details?.trim() || porDefecto;
  if (e.code === PG_SIN_PRIVILEGIO || e.message === "SIN_PERMISO") {
    return new ErrorEtiquetas("SIN_PERMISO", "No tenés permiso para imprimir etiquetas de Expedición.");
  }
  if (e.code === PG_DATOS_INVALIDOS || e.message === "DATOS_INVALIDOS") return new ErrorEtiquetas("INVALIDO", detalle);
  if (e.code === PG_NO_ENCONTRADO || e.message === "NO_ENCONTRADO") return new ErrorEtiquetas("NO_ENCONTRADO", detalle);
  return errorDb(rpc, e);
}

/* ---------------- Lecturas ---------------- */

/** Lote por id; inexistente (o invisible por RLS) → ErrorEtiquetas NO_ENCONTRADO. */
export async function leerLote(supabase: SupabaseClient, id: number): Promise<LoteEtiquetas> {
  const { data, error } = await supabase.from("expedicion_etiquetas_lotes").select(COLUMNAS_LOTE).eq("id", id).maybeSingle();
  if (error) throw errorDb("expedicion_etiquetas_lotes", error);
  if (!data) throw new ErrorEtiquetas("NO_ENCONTRADO", "No existe el lote.");
  return aLote(FilaLoteSchema.parse(data));
}

/**
 * Lotes más recientes (creado_en desc, id desc) hasta sumar MAX_HISTORIAL etiquetas: se agregan lotes
 * mientras el acumulado sea menor a MAX_HISTORIAL, así el lote que cruza el límite también se muestra.
 * Como cada lote tiene al menos 1 etiqueta, alcanza con traer MAX_HISTORIAL lotes.
 */
export async function leerHistorial(supabase: SupabaseClient): Promise<LoteEtiquetas[]> {
  const { data, error } = await supabase
    .from("expedicion_etiquetas_lotes")
    .select(COLUMNAS_LOTE)
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false })
    .limit(MAX_HISTORIAL);
  if (error) throw errorDb("expedicion_etiquetas_lotes", error);
  const filas = z.array(FilaLoteSchema).parse(data ?? []);
  const lotes: LoteEtiquetas[] = [];
  let acumulado = 0;
  for (const f of filas) {
    if (acumulado >= MAX_HISTORIAL) break;
    lotes.push(aLote(f));
    acumulado += f.cantidad;
  }
  return lotes;
}

/** Próximo número a reservar = contador.ultimo_numero + 1. */
export async function leerProxima(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase
    .from("expedicion_etiquetas_contador")
    .select("ultimo_numero")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw errorDb("expedicion_etiquetas_contador", error);
  if (!data) throw new Error("expedicion_etiquetas_contador: no hay fila (¿falta la migración o el permiso?).");
  return FilaContadorSchema.parse(data).ultimo_numero + 1;
}

/** Datos del GET. `puedeImprimir` se calcula afuera con la sesión. */
export async function leerEtiquetas(supabase: SupabaseClient, puedeImprimir: boolean): Promise<EtiquetasResponse> {
  const [proxima, lotes] = await Promise.all([leerProxima(supabase), leerHistorial(supabase)]);
  return { proxima, lotes, puedeImprimir };
}

/* ---------------- Escrituras (RPC) ---------------- */

/** Reserva `cantidad` números correlativos (lote `pendiente`) y devuelve el lote creado. */
export async function reservarEtiquetas(supabase: SupabaseClient, cantidad: number): Promise<LoteEtiquetas> {
  const { data, error } = await supabase.rpc("expedicion_reservar_etiquetas", { p_cantidad: cantidad });
  if (error) throw errorRpc("expedicion_reservar_etiquetas", error, "No se pudieron reservar las etiquetas.");
  const id = IdLoteRpcSchema.parse(data);
  return leerLote(supabase, id);
}

/** Guarda cómo salió una impresión (o reimpresión) del lote y devuelve el lote actualizado. */
export async function guardarResultado(
  supabase: SupabaseClient,
  id: number,
  body: ResultadoLoteBody,
): Promise<LoteEtiquetas> {
  const { error } = await supabase.rpc("expedicion_resultado_etiquetas", {
    p_lote: id,
    p_estado: body.estado,
    p_impresora: body.impresora ?? null,
    p_mensaje: body.mensaje ?? null,
  });
  if (error) throw errorRpc("expedicion_resultado_etiquetas", error, "No se pudo guardar el resultado.");
  return leerLote(supabase, id);
}
