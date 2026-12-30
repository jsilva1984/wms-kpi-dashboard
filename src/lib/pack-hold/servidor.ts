// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { conSesion } from "@/lib/auth/sesion";
import { idLoteDe, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { GuiasCabWmsSchema, type GuiasCabWms } from "@/lib/expedicion/guias";
import { conTope, enParalelo, puedeGuias } from "@/lib/expedicion/guiasServidor";
import { ErrorSupabase, leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import {
  armarTramos,
  contenedoresDe,
  DetalleGuiaWmsSchema,
  DIAS_VENTANA,
  diasHabiles,
  filasPackHold,
  inicioVentana,
  parsearPackingCantidades,
  type ContenedorGuia,
  type FilaGuiaPackHold,
  type SkuCantidad,
  type Tramo,
} from "@/lib/pack-hold/reglas";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, endpointCajasGuia, WmsError, type SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias } from "@/lib/wms/paginar";
import type { Permiso, Sesion } from "@/schemas/auth/permisos";
import {
  CrearPlanResponseSchema,
  DIAS_EVENTOS,
  ErrorPackHoldSchema,
  EstadoPlanSchema,
  LayoutResponseSchema,
  MAX_EVENTOS,
  MAX_PLANES_CERRADOS,
  MINUTOS_VIGENCIA,
  ResultadoSchema,
  TipoEventoSchema,
  ZonaSchema,
  type ActualizarResponse,
  type CrearPlanResponse,
  type DetalleGuia,
  type EventosResponse,
  type FilaLayout,
  type Guia,
  type GuiasResponse,
  type LayoutResponse,
  type Plan,
  type PlanesResponse,
  type Resultado,
  type ZonasResponse,
} from "@/schemas/pack-hold/packHold";

/**
 * Lógica de servidor de Pack and Hold (contrato src/schemas/pack-hold/packHold.ts).
 * Lecturas con el cliente del usuario (RLS); escrituras solo por las RPC `pack_hold_*`. Nunca escribe en el WMS.
 */

/** Tope de filas del WMS: si llegan justas, la lectura quedó cortada. */
const LIMITE_FILAS = 5000;
const DETALLES_EN_PARALELO = 6;
/** Desde el inicio de la actualización: pasado esto no se piden más detalles. */
const LIMITE_DETALLES_MS = 45_000;
/** Topes de cada lectura (con sus reintentos), para terminar dentro de los 120 s de la ruta. */
const TOPE_GUIAS_MS = 60_000;
const TOPE_LECTURA_MS = 20_000;
/** Buscar un contenedor: el handheld espera 30 s en total. */
const LIMITE_BUSQUEDA_MS = 15_000;
/** Ids por consulta: van en la URL. */
const IDS_POR_LOTE = 200;
const PLANES_ACTIVOS = ["pendiente", "en_curso"];

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorPackHoldSchema>;
type CodigoError = CuerpoError["error"];

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  WMS: 502,
  ERROR: 500,
};

/** Error esperado, con mensaje para el usuario. */
class ErrorPackHold extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorPackHold";
    this.codigo = codigo;
  }
}

function responderError(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>({ error, mensaje }, { status: STATUS[error], headers: { "Cache-Control": "no-store" } });
}

/** Errores que levantan las RPC, con el motivo en `detail`. */
function deRpc(err: ErrorSupabase): Response | null {
  const detalle = err.details?.trim();
  if (err.code === "42501") return responderError("SIN_PERMISO", detalle || "No tenés permiso para esta acción.");
  if (err.code === "22023") return responderError("INVALIDO", detalle || "Datos inválidos.");
  if (err.code === "P0002") return responderError("NO_ENCONTRADO", detalle || "No se encontró lo que buscabas. Actualizá la pantalla.");
  if (err.code === "P0001" && err.menciona("CONFLICTO")) {
    return responderError("CONFLICTO", detalle || "Los datos cambiaron. Actualizá la pantalla.");
  }
  return null;
}

/** Cualquier excepción → respuesta de error del contrato. Del WMS se registra solo el mensaje. */
function responderExcepcion(contexto: string, err: unknown): Response {
  if (err instanceof ErrorPackHold) return responderError(err.codigo, err.message);
  if (err instanceof WmsError) {
    console.error(`[pack-hold] ${contexto}: ${err.codigo}: ${err.message}`);
    return responderError("WMS", err.message);
  }
  const respuesta = err instanceof ErrorSupabase ? deRpc(err) : null;
  if (respuesta) return respuesta;
  console.error(`[pack-hold] ${contexto}:`, err);
  return responderError("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

/* ---------------- Rutas ---------------- */

type Ctx = { req: NextRequest; sesion: Sesion; supabase: SupabaseClient };

/** Admin o alguno de los permisos. */
export const puedeAlguno = (sesion: Sesion, permisos: readonly Permiso[]): boolean => permisos.some((p) => puedeGuias(sesion, p));

export function exigirPermiso(sesion: Sesion, ...permisos: Permiso[]): void {
  if (!puedeAlguno(sesion, permisos)) throw new ErrorPackHold("SIN_PERMISO", "No tenés permiso para esta acción de Pack and Hold.");
}

/** Handler con sesión, alguno de los `permisos`, respuesta validada con `salida` y errores del contrato. */
export const atender = <S extends z.ZodType>(
  contexto: string,
  permisos: readonly Permiso[],
  salida: S,
  hacer: (ctx: Ctx) => Promise<z.input<S>>,
): ((req: NextRequest) => Promise<Response>) =>
  conSesion(async (req, { sesion, supabase }) => {
    await connection();
    try {
      exigirPermiso(sesion, ...permisos);
      return responderValidado(`pack-hold ${contexto}`, salida, await hacer({ req, sesion, supabase }));
    } catch (err) {
      return responderExcepcion(contexto, err);
    }
  });

/** Body JSON validado; inválido → 400 con el primer mensaje de Zod. */
export async function cuerpoDe<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let json: unknown;
  try {
    json = (await req.json()) as unknown;
  } catch {
    throw new ErrorPackHold("INVALIDO", "El cuerpo no es JSON válido.");
  }
  const r = schema.safeParse(json);
  if (!r.success) throw new ErrorPackHold("INVALIDO", r.error.issues[0]?.message ?? "Datos inválidos.");
  return r.data;
}

/** Id numérico de la URL. */
export function idDe(valor: string): number {
  const id = idLoteDe(valor);
  if (id === null) throw new ErrorPackHold("INVALIDO", "Identificador inválido.");
  return id;
}

/* ---------------- Filas de la base ---------------- */

const entero = z.number().int();

const FilaGuiaSchema = z.object({
  cab_id: entero,
  numero: entero,
  cliente: z.string(),
  cliente_codigo: z.string().nullable(),
  creada_en: z.string(),
  cajas: entero,
  unidades: entero,
});
const FilaPosicionSchema = z.object({
  posicion: z.string(),
  cab_id: entero,
  registrada_en: z.string(),
  registrada_por_nombre: z.string().nullable(),
});
const FilaPlanSchema = z.object({
  id: entero,
  codigo: z.string(),
  cliente: z.string(),
  estado: EstadoPlanSchema,
  creado_en: z.string(),
  creado_por_nombre: z.string().nullable(),
  cerrado_en: z.string().nullable(),
});
type FilaPlan = z.infer<typeof FilaPlanSchema>;
const COLUMNAS_PLAN = "id, codigo, cliente, estado, creado_en, creado_por_nombre, cerrado_en";
const FilaPlanGuiaSchema = z.object({ plan_id: entero, cab_id: entero });
const FilaPlanPosicionSchema = z.object({ plan_id: entero, posicion: z.string(), cab_id: entero, ok: z.boolean() });
const ConfigSchema = z.object({ leido_en: z.string().nullable(), layout_en: z.string().nullable(), layout_por: z.string().nullable() });

/** timestamptz de PostgREST → ISO con Z. */
const iso = (v: string): string => new Date(v).toISOString();
const isoONada = (v: string | null): string | null => (v === null ? null : iso(v));

async function leerConfig(supabase: SupabaseClient): Promise<z.infer<typeof ConfigSchema>> {
  const { data, error } = await supabase.from("pack_hold_config").select("leido_en, layout_en, layout_por").eq("id", 1).maybeSingle();
  if (error) throw new ErrorSupabase("leer pack_hold_config", error);
  return data ? ConfigSchema.parse(data) : { leido_en: null, layout_en: null, layout_por: null };
}

async function leerFeriados(supabase: SupabaseClient): Promise<Set<string>> {
  const filas = await leerPaginado("feriados", z.object({ fecha: z.string() }), (d, h) =>
    supabase.from("feriados").select("fecha").order("fecha").range(d, h),
  );
  return new Set(filas.map((f) => f.fecha));
}

const leerPlanesActivos = (supabase: SupabaseClient): Promise<FilaPlan[]> =>
  leerPaginado("pack_hold_planes", FilaPlanSchema, (d, h) =>
    supabase.from("pack_hold_planes").select(COLUMNAS_PLAN).in("estado", PLANES_ACTIVOS).order("id", { ascending: false }).range(d, h),
  );

async function leerPlanesCerrados(supabase: SupabaseClient): Promise<FilaPlan[]> {
  const { data, error } = await supabase
    .from("pack_hold_planes")
    .select(COLUMNAS_PLAN)
    .in("estado", ["completo", "cancelado"])
    .order("cerrado_en", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .limit(MAX_PLANES_CERRADOS);
  if (error) throw new ErrorSupabase("leer pack_hold_planes (cerrados)", error);
  return z.array(FilaPlanSchema).parse(data ?? []);
}

async function leerPlanGuias(supabase: SupabaseClient, planIds: readonly number[]): Promise<z.infer<typeof FilaPlanGuiaSchema>[]> {
  if (planIds.length === 0) return [];
  return leerPaginado("pack_hold_plan_guias", FilaPlanGuiaSchema, (d, h) =>
    supabase.from("pack_hold_plan_guias").select("plan_id, cab_id").in("plan_id", planIds).order("plan_id").order("cab_id").range(d, h),
  );
}

async function leerPlanPosiciones(supabase: SupabaseClient, planIds: readonly number[]): Promise<z.infer<typeof FilaPlanPosicionSchema>[]> {
  if (planIds.length === 0) return [];
  return leerPaginado("pack_hold_plan_posiciones", FilaPlanPosicionSchema, (d, h) =>
    supabase
      .from("pack_hold_plan_posiciones")
      .select("plan_id, posicion, cab_id, ok")
      .in("plan_id", planIds)
      .order("plan_id")
      .order("orden")
      .order("posicion")
      .range(d, h),
  );
}

/** cab_id → número de guía (también de las retiradas y despachadas). */
async function leerNumeros(supabase: SupabaseClient, cabIds: readonly number[]): Promise<Map<number, number>> {
  const ids = [...new Set(cabIds)];
  const lotes: number[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_LOTE) lotes.push(ids.slice(i, i + IDS_POR_LOTE));
  const paginas = await Promise.all(
    lotes.map((lote) =>
      leerPaginado("pack_hold_guias (números)", z.object({ cab_id: entero, numero: entero }), (d, h) =>
        supabase.from("pack_hold_guias").select("cab_id, numero").in("cab_id", lote).order("cab_id").range(d, h),
      ),
    ),
  );
  return new Map(paginas.flat().map((g) => [g.cab_id, g.numero]));
}

/* ---------------- GET guias ---------------- */

/** Guías pendientes con sus posiciones y su plan activo, la más vieja primero. */
async function armarGuias(supabase: SupabaseClient): Promise<Guia[]> {
  const [filas, posiciones, planes, feriados] = await Promise.all([
    leerPaginado("pack_hold_guias", FilaGuiaSchema, (d, h) =>
      supabase
        .from("pack_hold_guias")
        .select("cab_id, numero, cliente, cliente_codigo, creada_en, cajas, unidades")
        .eq("estado", "pendiente")
        .order("creada_en")
        .order("cab_id")
        .range(d, h),
    ),
    leerPaginado("pack_hold_posiciones", FilaPosicionSchema, (d, h) =>
      supabase.from("pack_hold_posiciones").select("posicion, cab_id, registrada_en, registrada_por_nombre").order("posicion").range(d, h),
    ),
    leerPlanesActivos(supabase),
    leerFeriados(supabase),
  ]);
  const planPorId = new Map(planes.map((p) => [p.id, { id: p.id, codigo: p.codigo }]));
  const planPorGuia = new Map(
    (await leerPlanGuias(supabase, [...planPorId.keys()])).map((g) => [g.cab_id, planPorId.get(g.plan_id) ?? null]),
  );
  const porGuia = new Map<number, Guia["posiciones"]>();
  for (const p of posiciones) {
    const lista = porGuia.get(p.cab_id) ?? [];
    lista.push({ posicion: p.posicion, registradaEn: iso(p.registrada_en), registradaPor: p.registrada_por_nombre });
    porGuia.set(p.cab_id, lista);
  }
  const hoy = hoyArgentina();
  return filas.map((f): Guia => {
    const plan = planPorGuia.get(f.cab_id) ?? null;
    const suyas = porGuia.get(f.cab_id) ?? [];
    return {
      cabId: f.cab_id,
      numero: f.numero,
      cliente: f.cliente,
      clienteCodigo: f.cliente_codigo,
      creadaEn: iso(f.creada_en),
      diasHabiles: diasHabiles(f.creada_en, hoy, feriados),
      cajas: f.cajas,
      unidades: f.unidades,
      estado: plan ? "en_plan" : suyas.length > 0 ? "ubicada" : "sin_ubicar",
      posiciones: suyas,
      plan,
    };
  });
}

async function hayLayout(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.from("pack_hold_layout").select("posicion").limit(1);
  if (error) throw new ErrorSupabase("leer pack_hold_layout", error);
  return (data ?? []).length > 0;
}

export async function leerGuias(supabase: SupabaseClient, sesion: Sesion): Promise<GuiasResponse> {
  const [guias, config, layout] = await Promise.all([armarGuias(supabase), leerConfig(supabase), hayLayout(supabase)]);
  return {
    guias,
    actualizadoEn: isoONada(config.leido_en),
    hayLayout: layout,
    puedeActualizar: puedeAlguno(sesion, ["pack_hold.actualizar"]),
    puedeCorregir: puedeAlguno(sesion, ["pack_hold.corregir"]),
  };
}

/* ---------------- GET guias/[id] ---------------- */

/** SKU por contenedor; null si el WMS no lo devolvió. */
async function leerPacking(cabId: number): Promise<Map<string, SkuCantidad[]> | null> {
  try {
    const sesion = await abrirSesionWms();
    const form = new URLSearchParams({ cabId: String(cabId) });
    const skus = parsearPackingCantidades(await conTope("Packing list", TOPE_LECTURA_MS, sesion.postCsv("despacho/packing_list", form)));
    if (skus !== null && skus.size > 0) return skus;
    console.error("[pack-hold] despacho/packing_list: vino vacío o con cantidades ilegibles.");
  } catch (err) {
    if (!(err instanceof WmsError)) throw err;
    console.error(`[pack-hold] despacho/packing_list: ${err.codigo}: ${err.message}`);
  }
  return null;
}

export async function leerDetalleGuia(supabase: SupabaseClient, cabId: number): Promise<DetalleGuia> {
  if (!(await leerNumeros(supabase, [cabId])).has(cabId)) throw new ErrorPackHold("NO_ENCONTRADO", "No existe la guía.");
  const [contenedores, packing] = await Promise.all([
    leerPaginado(
      "pack_hold_contenedores",
      z.object({ contenedor: z.string(), unidades: entero, remito: z.string().nullable() }),
      (d, h) =>
        supabase.from("pack_hold_contenedores").select("contenedor, unidades, remito").eq("cab_id", cabId).order("contenedor").range(d, h),
    ),
    leerPacking(cabId),
  ]);
  return {
    contenedores: contenedores.map((c) => ({ ...c, skus: packing?.get(c.contenedor) ?? [] })),
    packingLeido: packing !== null,
  };
}

/* ---------------- Lecturas del WMS ---------------- */

/** Valida lo que mandó el WMS. Se registran solo ruta y código: el detalle de Zod puede citar valores. */
function validarWms<S extends z.ZodType>(que: string, ruta: string, schema: S, crudo: unknown): z.output<S> {
  const parsed = schema.safeParse(crudo);
  if (parsed.success) return parsed.data;
  const donde = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.code}`).join("; ");
  console.error(`[pack-hold] ${ruta} fuera de formato: ${donde}`);
  throw new WmsError("WMS_ERROR", `${que}: el WMS respondió en un formato inesperado.`);
}

const PAGINA_UNICA = { page: "1", start: "0", limit: String(LIMITE_FILAS) };

/** Guías de todos los tipos de un tramo, o solo las que llevan `caja`. */
async function leerCabeceras(sesion: SesionWms, tramo: Tramo, topeMs: number, caja?: string): Promise<GuiasCabWms> {
  const params = new URLSearchParams({ fecha_dd: tramo.desde, fecha_hh: tramo.hasta, ...PAGINA_UNICA });
  if (caja !== undefined) params.set("caja", caja);
  const crudo = await conTope("Guías", topeMs, sesion.getJson("despacho/find_by_cab", params));
  const guias = validarWms("Guías", "despacho/find_by_cab", GuiasCabWmsSchema, crudo);
  if (guias.length >= LIMITE_FILAS) {
    throw new WmsError("WMS_ERROR", "Guías: el WMS devolvió una lectura incompleta. No se cambió nada.");
  }
  return guias;
}

/** Elemento de `p_detalles` de pack_hold_guardar. */
type DetalleRpc = { cab_id: number; cajas: number; contenedores: ContenedorGuia[] };

async function leerDetalle(sesion: SesionWms, guia: FilaGuiaPackHold, topeMs: number): Promise<DetalleRpc> {
  const crudo = await conTope("Contenedores", topeMs, sesion.getJson(endpointCajasGuia(guia.cab_id), new URLSearchParams(PAGINA_UNICA)));
  const filas = validarWms("Contenedores", "despacho/find_by_det", DetalleGuiaWmsSchema, crudo);
  if (filas.length >= LIMITE_FILAS) throw new WmsError("WMS_ERROR", "Contenedores: el WMS devolvió una lectura incompleta.");
  const contenedores = contenedoresDe(filas);
  if (contenedores.length === 0 && guia.cajas > 0) {
    throw new WmsError("WMS_ERROR", `La guía ${guia.numero} vino del WMS sin contenedores.`);
  }
  return { cab_id: guia.cab_id, cajas: guia.cajas, contenedores };
}

/** Lee detalles en orden hasta `limite` (epoch ms). Los que fallan se registran y no se devuelven. */
async function leerDetalles(sesion: SesionWms, guias: readonly FilaGuiaPackHold[], limite: number): Promise<DetalleRpc[]> {
  const leidos: DetalleRpc[] = [];
  let sesionCaida = false;
  await enParalelo(
    guias,
    DETALLES_EN_PARALELO,
    async (g) => {
      try {
        leidos.push(await leerDetalle(sesion, g, TOPE_LECTURA_MS));
      } catch (err) {
        if (!(err instanceof WmsError)) throw err;
        if (err.codigo === "WMS_LOGIN") sesionCaida = true;
        console.error(`[pack-hold] despacho/find_by_det: ${err.codigo}: ${err.message}`);
      }
    },
    () => !sesionCaida && Date.now() < limite,
  );
  return leidos;
}

const GuardarRpcSchema = z.object({ nuevas: entero, despachadas: entero });

/** `desde` null = suma guías sueltas, sin dar por despachada ninguna. */
const guardar = async (
  supabase: SupabaseClient,
  leidoEn: string,
  desde: string | null,
  guias: readonly FilaGuiaPackHold[],
  detalles: readonly DetalleRpc[],
): Promise<z.infer<typeof GuardarRpcSchema>> =>
  GuardarRpcSchema.parse(
    await llamarRpc(supabase, "pack_hold_guardar", {
      p_leido_en: leidoEn,
      p_desde: desde === null ? null : `${desde}T00:00:00-03:00`,
      p_guias: guias,
      p_detalles: detalles,
    }),
  );

/* ---------------- POST actualizar ---------------- */

async function pendienteMasVieja(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase
    .from("pack_hold_guias")
    .select("creada_en")
    .eq("estado", "pendiente")
    .order("creada_en")
    .limit(1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer pack_hold_guias (más vieja)", error);
  return data ? z.object({ creada_en: z.string() }).parse(data).creada_en : null;
}

const FilaGuardadaSchema = z.object({ cab_id: entero, creada_en: z.string(), estado: z.string(), detalle_cajas: entero.nullable() });

const leerGuardadas = (supabase: SupabaseClient, desde: string): Promise<z.infer<typeof FilaGuardadaSchema>[]> =>
  leerPaginado("pack_hold_guias (guardadas)", FilaGuardadaSchema, (d, h) =>
    supabase
      .from("pack_hold_guias")
      .select("cab_id, creada_en, estado, detalle_cajas")
      .gte("creada_en", `${desde}T00:00:00-03:00`)
      .order("cab_id")
      .range(d, h),
  );

/** Lee del WMS las franquicias pendientes y sus contenedores. Si algún tramo falla no se guarda nada. */
export async function actualizar(supabase: SupabaseClient, forzar: boolean): Promise<ActualizarResponse> {
  const inicio = Date.now();
  if (!forzar) {
    const { leido_en } = await leerConfig(supabase);
    if (leido_en !== null && inicio - Date.parse(leido_en) < MINUTOS_VIGENCIA * 60_000) {
      return { leido: false, guias: 0, nuevas: 0, despachadas: 0, sinDetalle: 0 };
    }
  }
  const desde = inicioVentana(hoyArgentina(), await pendienteMasVieja(supabase));
  const guardadas = await leerGuardadas(supabase, desde);
  const tramos = armarTramos(desde, fechaHaceDias(-1));

  const leidoEn = new Date().toISOString();
  const sesion = await abrirSesionWms();
  const porTramo = await Promise.all(tramos.map((t) => leerCabeceras(sesion, t, TOPE_GUIAS_MS)));
  const crudas = porTramo.flat();
  if (crudas.length === 0) throw new WmsError("SIN_DATOS", "El WMS no devolvió guías: no se cambió nada.");
  // Un tramo vacío (de todos los tipos) donde hay pendientes guardadas es una lectura fallida: liberaría sus posiciones.
  const diasPendientes = guardadas.filter((g) => g.estado === "pendiente").map((g) => hoyArgentina(new Date(g.creada_en)));
  if (tramos.some((t, i) => porTramo[i]?.length === 0 && diasPendientes.some((d) => d >= t.desde && d <= t.hasta))) {
    throw new WmsError("SIN_DATOS", "Guías: el WMS devolvió una lectura incompleta. No se cambió nada.");
  }

  const filas = filasPackHold(crudas);
  const porId = new Map(guardadas.map((g) => [g.cab_id, g]));
  // Las ya retiradas siguen en DP_INICIADO hasta que se despachan: no hace falta releerlas.
  const pendientes = filas.filter((f) => porId.get(f.cab_id)?.estado !== "retirada");
  const faltaDetalle = (f: FilaGuiaPackHold): boolean => porId.get(f.cab_id)?.detalle_cajas !== f.cajas;
  const orden = [...pendientes.filter(faltaDetalle), ...pendientes.filter((f) => !faltaDetalle(f))];
  const detalles = await leerDetalles(sesion, orden, inicio + LIMITE_DETALLES_MS);

  const { nuevas, despachadas } = await guardar(supabase, leidoEn, desde, filas, detalles);
  const leidos = new Set(detalles.map((d) => d.cab_id));
  const sinDetalle = pendientes.filter((f) => f.cajas > 0 && faltaDetalle(f) && !leidos.has(f.cab_id)).length;
  return { leido: true, guias: pendientes.length, nuevas, despachadas, sinDetalle };
}

/* ---------------- Lecturas de contenedores y posiciones ---------------- */

const resultadoRpc = async (supabase: SupabaseClient, rpc: string, args: Record<string, unknown>): Promise<Resultado> =>
  ResultadoSchema.parse(await llamarRpc(supabase, rpc, args));

/** Franquicia pendiente del WMS que lleva exactamente ese contenedor, con su detalle; null si no hay. */
async function buscarEnWms(contenedor: string): Promise<{ guia: FilaGuiaPackHold; detalle: DetalleRpc } | null> {
  const limite = Date.now() + LIMITE_BUSQUEDA_MS;
  const restante = () => Math.max(1000, limite - Date.now());
  const sesion = await conTope("Entrada al WMS", LIMITE_BUSQUEDA_MS, abrirSesionWms());
  const tramo = { desde: fechaHaceDias(DIAS_VENTANA), hasta: fechaHaceDias(-1) };
  const candidatas = filasPackHold(await leerCabeceras(sesion, tramo, restante(), contenedor));

  // El filtro del WMS puede traer coincidencias parciales: vale solo la que tiene el contenedor exacto.
  const halladas: { guia: FilaGuiaPackHold; detalle: DetalleRpc }[] = [];
  let leidas = 0;
  await enParalelo(
    candidatas,
    DETALLES_EN_PARALELO,
    async (guia) => {
      const detalle = await leerDetalle(sesion, guia, restante());
      leidas++;
      if (detalle.contenedores.some((c) => c.contenedor === contenedor)) halladas.push({ guia, detalle });
    },
    () => halladas.length === 0 && Date.now() < limite,
  );
  const hallada = halladas[0] ?? null;
  if (hallada === null && leidas < candidatas.length) {
    throw new WmsError("WMS_ERROR", "El WMS tardó demasiado en buscar el contenedor. Probá de nuevo.");
  }
  return hallada;
}

/** A qué guía pertenece. Si no está guardado, o su guía ya no está pendiente (pudo pasar a otra), lo busca en el WMS y lo guarda. */
export async function buscarContenedor(supabase: SupabaseClient, contenedor: string): Promise<Resultado> {
  const consultar = () => resultadoRpc(supabase, "pack_hold_contenedor", { p_contenedor: contenedor });
  const guardado = await consultar();
  const conocido = guardado.codigo === "guia_no_pendiente";
  if (guardado.codigo !== "contenedor_desconocido" && !conocido) return guardado;
  const leidoEn = new Date().toISOString();
  let hallada: Awaited<ReturnType<typeof buscarEnWms>>;
  try {
    hallada = await buscarEnWms(contenedor);
  } catch (err) {
    // Sin el WMS, lo guardado alcanza para rechazarlo.
    if (conocido && err instanceof WmsError) return guardado;
    throw err;
  }
  if (hallada === null) return guardado;
  await guardar(supabase, leidoEn, null, [hallada.guia], [hallada.detalle]);
  return consultar();
}

export async function ubicar(supabase: SupabaseClient, contenedor: string, posicion: string): Promise<Resultado> {
  const previo = await buscarContenedor(supabase, contenedor);
  // Los demás rechazos los repite la RPC, que además deja el evento.
  if (previo.codigo === "contenedor_desconocido") return previo;
  return resultadoRpc(supabase, "pack_hold_ubicar", { p_contenedor: contenedor, p_posicion: posicion });
}

export const liberar = (supabase: SupabaseClient, posicion: string): Promise<Resultado> =>
  resultadoRpc(supabase, "pack_hold_liberar", { p_posicion: posicion });

export const recoger = (supabase: SupabaseClient, plan: number, posicion: string, contenedor: string): Promise<Resultado> =>
  resultadoRpc(supabase, "pack_hold_recoger", { p_plan: plan, p_posicion: posicion, p_contenedor: contenedor });

/* ---------------- Planes ---------------- */

async function armarPlanes(supabase: SupabaseClient, filas: readonly FilaPlan[]): Promise<Plan[]> {
  const ids = filas.map((p) => p.id);
  const [guias, posiciones] = await Promise.all([leerPlanGuias(supabase, ids), leerPlanPosiciones(supabase, ids)]);
  const numeros = await leerNumeros(supabase, [...guias, ...posiciones].map((g) => g.cab_id));
  const numeroDe = (cabId: number): number => {
    const numero = numeros.get(cabId);
    if (numero === undefined) throw new Error("pack_hold: un plan tiene una guía que no está en pack_hold_guias.");
    return numero;
  };
  const planes = new Map(
    filas.map((p): [number, Plan] => [
      p.id,
      {
        id: p.id,
        codigo: p.codigo,
        cliente: p.cliente,
        estado: p.estado,
        creadoEn: iso(p.creado_en),
        creadoPor: p.creado_por_nombre,
        cerradoEn: isoONada(p.cerrado_en),
        guias: [],
        posiciones: [],
      },
    ]),
  );
  for (const g of guias) planes.get(g.plan_id)?.guias.push(numeroDe(g.cab_id));
  for (const p of posiciones) planes.get(p.plan_id)?.posiciones.push({ posicion: p.posicion, guia: numeroDe(p.cab_id), ok: p.ok });
  return [...planes.values()];
}

/** Activos primero (más nuevos arriba) y después los últimos cerrados. */
export async function leerPlanes(supabase: SupabaseClient, soloActivos: boolean): Promise<PlanesResponse> {
  if (soloActivos) return { planes: await armarPlanes(supabase, await leerPlanesActivos(supabase)), disponibles: [] };
  const [activos, cerrados, guias] = await Promise.all([
    leerPlanesActivos(supabase),
    leerPlanesCerrados(supabase),
    armarGuias(supabase),
  ]);
  // Un plan que se cerró entre las dos lecturas puede venir en ambas.
  const unicos = [...new Map([...activos, ...cerrados].map((p) => [p.id, p])).values()];
  return {
    planes: await armarPlanes(supabase, unicos),
    disponibles: guias
      .filter((g) => g.estado === "ubicada")
      .sort((a, b) => a.cliente.localeCompare(b.cliente, "es") || a.numero - b.numero),
  };
}

export const crearPlan = async (supabase: SupabaseClient, cabIds: readonly number[]): Promise<CrearPlanResponse> =>
  CrearPlanResponseSchema.parse(await llamarRpc(supabase, "pack_hold_plan_crear", { p_cabs: [...new Set(cabIds)] }));

export async function cancelarPlan(supabase: SupabaseClient, id: number): Promise<{ ok: true }> {
  await llamarRpc(supabase, "pack_hold_plan_cancelar", { p_id: id });
  return { ok: true };
}

/* ---------------- Zonas y layout ---------------- */

export async function leerZonas(supabase: SupabaseClient): Promise<ZonasResponse> {
  const [zonas, config] = await Promise.all([llamarRpc(supabase, "pack_hold_zonas_resumen", {}), leerConfig(supabase)]);
  return { zonas: z.array(ZonaSchema).parse(zonas), layoutEn: isoONada(config.layout_en), layoutPor: config.layout_por };
}

export async function cambiarZona(supabase: SupabaseClient, zona: string, habilitada: boolean): Promise<{ ok: true }> {
  await llamarRpc(supabase, "pack_hold_zona", { p_zona: zona, p_habilitada: habilitada });
  return { ok: true };
}

export const importarLayout = async (supabase: SupabaseClient, filas: readonly FilaLayout[]): Promise<LayoutResponse> =>
  LayoutResponseSchema.parse(await llamarRpc(supabase, "pack_hold_layout_importar", { p_filas: filas }));

/* ---------------- Eventos ---------------- */

const FilaEventoSchema = z.object({
  id: entero,
  tipo: TipoEventoSchema,
  ok: z.boolean(),
  mensaje: z.string().nullable(),
  contenedor: z.string().nullable(),
  guia: entero.nullable(),
  posicion: z.string().nullable(),
  plan: z.string().nullable(),
  usuario_nombre: z.string().nullable(),
  en: z.string(),
});

export async function leerEventos(supabase: SupabaseClient): Promise<EventosResponse> {
  const desde = `${fechaHaceDias(DIAS_EVENTOS)}T00:00:00-03:00`;
  // Hasta MAX_EVENTOS + 1 filas: la de más dice si quedaron afuera.
  const filas = await leerPaginado("pack_hold_eventos", FilaEventoSchema, (d, h) =>
    supabase
      .from("pack_hold_eventos")
      .select("id, tipo, ok, mensaje, contenedor, guia, posicion, plan, usuario_nombre, en")
      .gte("en", desde)
      .order("en", { ascending: false })
      .order("id", { ascending: false })
      .range(d, Math.min(h, MAX_EVENTOS)),
  );
  return {
    eventos: filas.slice(0, MAX_EVENTOS).map(({ usuario_nombre, en, ...e }) => ({ ...e, usuario: usuario_nombre, en: iso(en) })),
    truncado: filas.length > MAX_EVENTOS,
  };
}
