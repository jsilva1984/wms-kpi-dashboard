// Solo servidor: Planificar pedidos No Ecom (F3 y F4 AWADA). Lee el WMS con la cuenta de planificación, guarda la foto de
// líneas pendientes, cierra planes y ejecuta corridas plan por plan. La autorización final la hacen las RPC.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { cargarMaestros } from "@/lib/maestros/cargar";
import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { esMarcaAwada, subolaAwada } from "@/lib/planificacion/grtAwada";
import { ejecutarOlasAwada, PROGRESO_VACIO, type PlanAwadaEjecutable, type ProgresoAwada } from "@/lib/planificacion/grtEjecucionAwada";
import { aLineaWms, ejecutarPlan, type ResultadoPlan, esPendiente, esPendientePickeado, type DepsEjecucion, type LineaWms, type PlanEjecutable } from "@/lib/planificacion/grtEjecucion";
import {
  claveLinea,
  emparejarConLineasVigentes,
  esGrupoBolsas,
  esPedidoPes,
  subolaDeLinea,
  type LineaVigente,
} from "@/lib/planificacion/grtReglas";
import { mensajePedidoEnRevision, primerPedidoEnRevision, separarPorRevision } from "@/lib/planificacion/revision";
import { leerPedidosEnRevision } from "@/lib/planificacion/revisionServidor";
import { abrirSesionPlanificacion, leerSectores, leerSectoresSugeridos } from "@/lib/planificacion/wms";
import { derivarGrupoTienda } from "@/lib/reglas/derivados";
import { hoyArgentina } from "@/lib/reglas/ecom";
import type { SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias, pedirTodo } from "@/lib/wms/paginar";
import {
  SIN_GRUPO_CLIENTE,
  SUBOLA_UNIFICADA,
  TrozoAwadaSchema,
  type CerrarPlanBody,
  type ClaveLinea,
  type CorridaGrt,
  type LecturaGrtResponse,
  type LineaGrt,
  type OpcionesGrtResponse,
  type PlanGrt,
  type TipoGrt,
} from "@/schemas/planificacion/grt";

/** Error de negocio con código para la respuesta HTTP. */
export class ErrorGrt extends Error {
  constructor(
    readonly codigo: "INVALIDO" | "CONFLICTO" | "NO_ENCONTRADO",
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorGrt";
  }
}

/** Días hacia atrás que se leen de la grilla (igual que el Agente del Panel). */
export const DIAS_LECTURA = 30;
const ENDPOINT_GRILLA = "pedido/find_resumen_grupo_tienda_by";

/* ---------------- Lectura del WMS ---------------- */

async function leerGrilla(sesion: SesionWms, desde: string, tipo: TipoGrt | null): Promise<LineaWms[]> {
  const filas = await pedirTodo(sesion, ENDPOINT_GRILLA, desde, tipo ? { tipo_orden: tipo } : {});
  const vistas = new Map<string, LineaWms>();
  for (const f of filas) {
    const l = aLineaWms(f);
    if (l && !vistas.has(claveLinea(l))) vistas.set(claveLinea(l), l);
  }
  return [...vistas.values()];
}

/**
 * Líneas pendientes de planificar: Reposición de la grilla completa y B2B de la consulta filtrada por tipo
 * (la única en la que el WMS completa "Es retira?"). Además, de todas las marcas, las de pedidos pickeados con unidades
 * sin planificar (modo Pickeados), marcadas con `pickeado`.
 */
async function leerPendientesWms(sesion: SesionWms): Promise<(LineaWms & { pickeado: boolean })[]> {
  const desde = fechaHaceDias(DIAS_LECTURA);
  const [general, b2b] = await Promise.all([leerGrilla(sesion, desde, null), leerGrilla(sesion, desde, "B2B")]);
  if (general.length === 0) throw new ErrorGrt("CONFLICTO", `El WMS no devolvió pedidos por GR&T desde ${desde}: no se actualizó nada.`);
  const out: (LineaWms & { pickeado: boolean })[] = [];
  for (const l of [...general.filter((x) => x.tipoOrden !== "B2B"), ...b2b.filter((x) => x.tipoOrden === "B2B")]) {
    if (esPendiente(l)) out.push({ ...l, pickeado: false });
    else if (esPendientePickeado(l)) out.push({ ...l, pickeado: true });
  }
  return out;
}

const MarcaRowSchema = z.object({ id: z.uuid(), nombre_wms: z.string() });

/** Relee el WMS y reemplaza la foto de líneas pendientes (con tienda, grupo de clientes y subola resueltos). */
export async function actualizarLineas(supabase: SupabaseClient): Promise<LecturaGrtResponse> {
  const inicio = Date.now();
  const sesion = await abrirSesionPlanificacion();
  const [lineas, maestros, marcasRes] = await Promise.all([
    leerPendientesWms(sesion),
    cargarMaestros(supabase),
    supabase.from("marcas").select("id, nombre_wms").eq("activa", true),
  ]);
  if (marcasRes.error) throw new Error(`leer marcas: ${marcasRes.error.message}`);
  const marcaPorSeller = new Map(z.array(MarcaRowSchema).parse(marcasRes.data).map((m) => [m.nombre_wms.trim(), m.id]));

  const derivados = derivarGrupoTienda(
    lineas.map((l) => ({ pedido: l.pedido, nombre_pedido: l.nombrePedido, fecha_creacion: l.fecha, tienda: l.tienda })),
    maestros,
  );
  let sinMarca = 0;
  const filas: Record<string, unknown>[] = [];
  lineas.forEach((l, i) => {
    const seller = (l.seller ?? "").trim() || "SIN SELLER";
    const marcaId = marcaPorSeller.get(seller);
    if (!marcaId) {
      sinMarca++;
      return;
    }
    const d = derivados[i];
    filas.push({
      pedido: l.pedido,
      grupo: l.grupo,
      tienda: l.tienda,
      tipo_orden: l.tipoOrden,
      marca_id: marcaId,
      seller,
      nombre_pedido: l.nombrePedido,
      tienda_nombre: d?.cliente ?? "SIN CLIENTE",
      grupo_cliente: d?.grupo_cliente ?? null,
      // AWADA no usa CAL/PERF: sus subolas son por grupo (accesorios, perfumes y deco juntos en ACC NEW).
      subola: esMarcaAwada(seller) ? subolaAwada(l.grupo) : subolaDeLinea(l.grupo, l.nombrePedido),
      uni: l.uni,
      uni_pend: l.uniPend,
      fecha_creacion: l.fecha,
      retira: l.tipoOrden === "B2B" ? l.retira : null,
      pickeado: l.pickeado,
    });
  });
  await llamarRpc(supabase, "planificar_grt_reemplazar_lineas", { p_filas: filas });
  return {
    pendientes: filas.length,
    porTipo: {
      REP: filas.filter((f) => f.tipo_orden === "REP").length,
      B2B: filas.filter((f) => f.tipo_orden === "B2B").length,
    },
    rechazadas: 0,
    sinMarca,
    segundos: Math.round((Date.now() - inicio) / 100) / 10,
  };
}

/* ---------------- Foto vigente y reservas ---------------- */

const LineaRowSchema = z.object({
  pedido: z.string(),
  grupo: z.string(),
  tienda: z.string(),
  tipo_orden: z.enum(["REP", "B2B"]),
  marca_id: z.uuid(),
  seller: z.string(),
  nombre_pedido: z.string().nullable(),
  tienda_nombre: z.string(),
  grupo_cliente: z.string().nullable(),
  subola: z.string(),
  uni: z.number().int(),
  uni_pend: z.number().int(),
  fecha_creacion: z.string().nullable(),
  retira: z.boolean().nullable(),
  pickeado: z.boolean(),
});
type LineaRow = z.infer<typeof LineaRowSchema>;

const COLUMNAS_LINEA =
  "pedido, grupo, tienda, tipo_orden, marca_id, seller, nombre_pedido, tienda_nombre, grupo_cliente, subola, uni, uni_pend, fecha_creacion, retira, pickeado";

const leerFilasLineas = (supabase: SupabaseClient) =>
  leerPaginado("planificar_grt_lineas", LineaRowSchema, (d, h) =>
    supabase.from("planificar_grt_lineas").select(COLUMNAS_LINEA).order("pedido").order("grupo").order("tienda").range(d, h),
  );

const ReservaRowSchema = z.object({ lineas: z.array(z.object({ pedido: z.string(), grupo: z.string(), tienda: z.string() })) });

/** Claves de las líneas que están en un plan cerrado o en una corrida que todavía no las planificó. */
async function clavesReservadas(supabase: SupabaseClient): Promise<Set<string>> {
  const filas = await leerPaginado("planificar_grt_planes", ReservaRowSchema, (d, h) =>
    supabase.from("planificar_grt_planes").select("lineas").in("estado", ["cerrado", "pendiente"]).order("id").range(d, h),
  );
  return new Set(filas.flatMap((p) => p.lineas.map(claveLinea)));
}

function diasDesde(fecha: string | null, hoy: string): number | null {
  if (!fecha) return null;
  return Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${fecha.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

const aLineaGrt = (r: LineaRow, hoy: string): LineaGrt => ({
  pedido: r.pedido,
  grupo: r.grupo,
  tienda: r.tienda,
  tiendaNombre: r.tienda_nombre,
  grupoCliente: r.grupo_cliente ?? SIN_GRUPO_CLIENTE,
  subola: r.subola,
  tipoOrden: r.tipo_orden,
  nombrePedido: r.nombre_pedido ?? "",
  seller: r.seller,
  marcaId: r.marca_id,
  fecha: r.fecha_creacion ? r.fecha_creacion.slice(0, 10) : null,
  dias: diasDesde(r.fecha_creacion, hoy),
  uni: r.uni,
  uniPend: r.uni_pend,
  pes: esPedidoPes(r.pedido),
  retira: r.retira === true,
  pickeado: r.pickeado,
});

const LecturaRowSchema = z.object({ leido_en: z.string(), leido_por_email: z.string().nullable() });

/**
 * Líneas del árbol (sin las reservadas ni las de pedidos en revisión) + datos de la última lectura.
 * Una línea reservada y en revisión cuenta como reservada: lineas + reservadas + enRevision = foto completa.
 */
export async function leerLineas(supabase: SupabaseClient) {
  const hoy = hoyArgentina();
  const [filas, reservadas, revision, lectura] = await Promise.all([
    leerFilasLineas(supabase),
    clavesReservadas(supabase),
    leerPedidosEnRevision(supabase),
    supabase.from("planificar_grt_lectura").select("leido_en, leido_por_email").maybeSingle(),
  ]);
  if (lectura.error) throw new Error(`leer planificar_grt_lectura: ${lectura.error.message}`);
  const l = lectura.data ? LecturaRowSchema.parse(lectura.data) : null;
  const libres = filas.filter((f) => !reservadas.has(claveLinea(f)));
  const { visibles, ocultas } = separarPorRevision(libres, revision);
  return {
    lineas: visibles.map((f) => aLineaGrt(f, hoy)),
    reservadas: filas.length - libres.length,
    enRevision: ocultas,
    leidoEn: l ? new Date(l.leido_en).toISOString() : null,
    leidoPor: l?.leido_por_email ?? null,
    hoy,
  };
}

/* ---------------- Opciones ---------------- */

const UsuarioWmsSchema = z.looseObject({ id: z.coerce.number().int().positive(), ssoId: z.string().trim().min(1) });

export async function leerOpciones(): Promise<OpcionesGrtResponse> {
  const sesion = await abrirSesionPlanificacion();
  const [sectores, sugeridos, usuarios] = await Promise.all([
    leerSectores(sesion),
    leerSectoresSugeridos(sesion),
    sesion.getJson("usuario/find_all", new URLSearchParams()),
  ]);
  const filas: unknown[] = Array.isArray(usuarios) ? usuarios : [];
  const pickers = filas.flatMap((u) => {
    const r = UsuarioWmsSchema.safeParse(u);
    if (!r.success) return [];
    const nombre = [r.data.nombre, r.data.apellido].filter((x): x is string => typeof x === "string" && x.trim() !== "").join(" ").trim();
    return [{ id: r.data.id, ssoId: r.data.ssoId, nombre: nombre || null }];
  });
  pickers.sort((a, b) => a.ssoId.localeCompare(b.ssoId));
  return { sectores, sugeridos, pickers };
}

/* ---------------- Planes ---------------- */

const PlanRowSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  nombre_cal_perf: z.string().nullable(),
  una_sola_ola: z.boolean(),
  tipo_orden: z.enum(["REP", "B2B"]),
  es_pes: z.boolean().nullable(),
  retira: z.boolean().nullable(),
  marca_id: z.uuid(),
  seller: z.string(),
  sector_id: z.number().int().nullable(),
  sector_nombre: z.string().nullable(),
  picker_id: z.number().int().nullable(),
  picker_sso: z.string().nullable(),
  lineas: z.array(z.object({ pedido: z.string(), grupo: z.string(), tienda: z.string(), subola: z.string(), fecha: z.string().nullable() })),
  cantidad_lineas: z.number().int(),
  cantidad_subolas: z.number().int(),
  unidades: z.number().int(),
  subolas: z.array(z.object({ subola: z.string(), lineas: z.number().int(), unidades: z.number().int(), olas: z.number().int().optional() })),
  unidades_por_ola: z.number().int().nullable(),
  olas: z.array(TrozoAwadaSchema).nullable(),
  pickeados: z.boolean(),
  progreso: z.unknown(),
  estado: z.enum(["cerrado", "pendiente", "ok", "sin_stock", "error", "omitida"]),
  mensaje: z.string().nullable(),
  corrida_id: z.number().int().nullable(),
  creado_por_email: z.string().nullable(),
  creado_en: z.string(),
  ejecutado_en: z.string().nullable(),
});
type PlanRow = z.infer<typeof PlanRowSchema>;
const COLUMNAS_PLAN =
  "id, nombre, nombre_cal_perf, una_sola_ola, tipo_orden, es_pes, retira, marca_id, seller, sector_id, sector_nombre, picker_id, picker_sso, lineas, cantidad_lineas, cantidad_subolas, unidades, subolas, unidades_por_ola, olas, pickeados, progreso, estado, mensaje, corrida_id, creado_por_email, creado_en, ejecutado_en";

const iso = (v: string) => new Date(v).toISOString();
const aPlan = (r: PlanRow): PlanGrt => ({
  id: r.id,
  nombre: r.nombre,
  nombreCalPerf: r.nombre_cal_perf,
  unaSolaOla: r.una_sola_ola,
  tipo: r.tipo_orden,
  esPes: r.es_pes,
  retira: r.retira,
  marcaId: r.marca_id,
  marca: r.seller,
  sectorNombre: r.sector_nombre,
  pickerSsoId: r.picker_sso,
  cantidadLineas: r.cantidad_lineas,
  cantidadSubolas: r.cantidad_subolas,
  unidades: r.unidades,
  subolas: r.subolas,
  awada:
    r.unidades_por_ola !== null
      ? { unidadesPorOla: r.unidades_por_ola, unificado: (r.olas ?? []).some((t) => t.subola === SUBOLA_UNIFICADA), pickeados: r.pickeados }
      : null,
  pickeados: r.pickeados,
  // No hay columna: un plan es de Bolsas si sus líneas son de los grupos de insumos (nunca se mezclan con mercadería).
  bolsas: r.lineas.length > 0 && r.lineas.every((l) => esGrupoBolsas(l.grupo)),
  estado: r.estado,
  mensaje: r.mensaje,
  corridaId: r.corrida_id,
  creadoPor: r.creado_por_email,
  creadoEn: iso(r.creado_en),
  ejecutadoEn: r.ejecutado_en ? iso(r.ejecutado_en) : null,
});

async function leerPlanRow(supabase: SupabaseClient, id: number): Promise<PlanRow> {
  const { data, error } = await supabase.from("planificar_grt_planes").select(COLUMNAS_PLAN).eq("id", id).maybeSingle();
  if (error) throw new Error(`leer planificar_grt_planes: ${error.message}`);
  if (!data) throw new ErrorGrt("NO_ENCONTRADO", "No existe el plan (o no tenés permiso para verlo).");
  return PlanRowSchema.parse(data);
}

/** Planes cerrados o en corrida + los ejecutados en los últimos 7 días (más nuevos primero). */
export async function leerPlanes(supabase: SupabaseClient): Promise<PlanGrt[]> {
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("planificar_grt_planes")
    .select(COLUMNAS_PLAN)
    .or(`estado.in.(cerrado,pendiente),creado_en.gte.${desde}`)
    .order("id", { ascending: false })
    .limit(800);
  if (error) throw new Error(`leer planificar_grt_planes: ${error.message}`);
  return z.array(PlanRowSchema).parse(data ?? []).map(aPlan);
}

/** Cierra un plan: lo verifica contra la foto vigente y lo reserva (no toca el WMS). */
export async function cerrarPlan(supabase: SupabaseClient, body: CerrarPlanBody): Promise<PlanGrt> {
  // Asignar pickers: ninguna ola mezcla calzado con ropa. El campo queda en el contrato y la tabla por los planes viejos.
  if (body.unaSolaOla === true) throw new ErrorGrt("INVALIDO", "Ya no se permite planificar CAL/PERF y resto en una sola ola.");
  const [filas, reservadas, revision] = await Promise.all([
    leerFilasLineas(supabase),
    clavesReservadas(supabase),
    leerPedidosEnRevision(supabase),
  ]);
  const pedidoEnRevision = primerPedidoEnRevision(body.lineas, revision);
  if (pedidoEnRevision) throw new ErrorGrt("CONFLICTO", mensajePedidoEnRevision(pedidoEnRevision));
  const vigentes = new Map<string, LineaVigente>(
    filas.map((f) => [
      claveLinea(f),
      {
        tipoOrden: f.tipo_orden,
        uniPend: f.uni_pend,
        marcaId: f.marca_id,
        seller: f.seller,
        nombrePedido: f.nombre_pedido,
        fecha: f.fecha_creacion ? f.fecha_creacion.slice(0, 10) : null,
        retira: f.retira,
        pickeado: f.pickeado,
      },
    ]),
  );
  const reservada = body.lineas.find((l) => reservadas.has(claveLinea(l)));
  if (reservada) throw new ErrorGrt("CONFLICTO", `La línea ${reservada.pedido} · ${reservada.grupo} ya está en otro plan. Actualizá la pantalla.`);

  const r = emparejarConLineasVigentes(body, vigentes);
  if (!r.ok) throw new ErrorGrt("INVALIDO", r.error);

  const id = await llamarRpc(supabase, "planificar_grt_cerrar", {
    p_plan: {
      nombre: body.nombre,
      nombre_cal_perf: r.nombreCalPerf,
      una_sola_ola: body.unaSolaOla,
      tipo_orden: body.tipo,
      es_pes: body.tipo === "B2B" ? body.esPes : null,
      retira: body.tipo === "B2B" ? body.retira : null,
      marca_id: body.marcaId,
      seller: r.seller,
      sector_id: body.sector?.id ?? null,
      sector_nombre: body.sector?.nombre ?? null,
      picker_id: body.picker?.id ?? null,
      picker_sso: body.picker?.ssoId ?? null,
      lineas: r.lineas,
      cantidad_subolas: r.cantidadSubolas,
      unidades: r.unidades,
      subolas: r.subolas,
      unidades_por_ola: body.awada?.unidadesPorOla ?? null,
      olas: r.olas,
      pickeados: body.pickeados || body.awada?.pickeados === true,
    },
  });
  return aPlan(await leerPlanRow(supabase, z.coerce.number().int().parse(id)));
}

export async function deshacerPlan(supabase: SupabaseClient, id: number): Promise<void> {
  const n = await llamarRpc(supabase, "planificar_grt_deshacer", { p_id: id });
  if (Number(n) !== 1) throw new ErrorGrt("CONFLICTO", "Solo se puede deshacer un plan cerrado (este ya entró a una corrida o no existe).");
}

/* ---------------- Corridas ---------------- */

const CorridaRowSchema = z.object({
  id: z.number().int(),
  estado: z.enum(["en_curso", "completa", "cortada", "cancelada", "error"]),
  pausa_seg: z.number().int(),
  planes_pedidos: z.number().int(),
  cortada_por_fallas: z.boolean(),
  mensaje: z.string().nullable(),
  creada_por_email: z.string().nullable(),
  creada_en: z.string(),
  finalizada_en: z.string().nullable(),
});
type CorridaRow = z.infer<typeof CorridaRowSchema>;
const COLUMNAS_CORRIDA = "id, estado, pausa_seg, planes_pedidos, cortada_por_fallas, mensaje, creada_por_email, creada_en, finalizada_en";
const EstadoPlanRowSchema = z.object({ corrida_id: z.number().int(), estado: z.string() });

async function aCorridas(supabase: SupabaseClient, filas: CorridaRow[]): Promise<CorridaGrt[]> {
  if (filas.length === 0) return [];
  const { data, error } = await supabase
    .from("planificar_grt_planes")
    .select("corrida_id, estado")
    .in(
      "corrida_id",
      filas.map((c) => c.id),
    );
  if (error) throw new Error(`leer planificar_grt_planes: ${error.message}`);
  const planes = z.array(EstadoPlanRowSchema).parse(data ?? []);
  const contar = (id: number, estado: string) => planes.filter((p) => p.corrida_id === id && p.estado === estado).length;
  return filas.map((c) => ({
    id: c.id,
    estado: c.estado,
    pausaSeg: c.pausa_seg,
    planesPedidos: c.planes_pedidos,
    planesOk: contar(c.id, "ok"),
    planesSinStock: contar(c.id, "sin_stock"),
    planesError: contar(c.id, "error"),
    planesOmitidos: contar(c.id, "omitida"),
    planesPendientes: contar(c.id, "pendiente"),
    cortadaPorFallas: c.cortada_por_fallas,
    mensaje: c.mensaje,
    creadaPor: c.creada_por_email,
    creadaEn: iso(c.creada_en),
    finalizadaEn: c.finalizada_en ? iso(c.finalizada_en) : null,
  }));
}

export async function leerCorridas(supabase: SupabaseClient): Promise<CorridaGrt[]> {
  const { data, error } = await supabase.from("planificar_grt_corridas").select(COLUMNAS_CORRIDA).order("id", { ascending: false }).limit(10);
  if (error) throw new Error(`leer planificar_grt_corridas: ${error.message}`);
  const filas = z.array(CorridaRowSchema).parse(data ?? []);
  filas.sort((a, b) => Number(b.estado === "en_curso") - Number(a.estado === "en_curso"));
  return aCorridas(supabase, filas);
}

export async function leerCorrida(supabase: SupabaseClient, id: number): Promise<CorridaGrt> {
  const { data, error } = await supabase.from("planificar_grt_corridas").select(COLUMNAS_CORRIDA).eq("id", id).maybeSingle();
  if (error) throw new Error(`leer planificar_grt_corridas: ${error.message}`);
  if (!data) throw new ErrorGrt("NO_ENCONTRADO", "No existe la corrida.");
  const [c] = await aCorridas(supabase, [CorridaRowSchema.parse(data)]);
  if (!c) throw new ErrorGrt("NO_ENCONTRADO", "No existe la corrida.");
  return c;
}

export async function crearCorrida(supabase: SupabaseClient, planIds: number[], pausaSeg: number): Promise<CorridaGrt> {
  const id = await llamarRpc(supabase, "planificar_grt_crear_corrida", { p_plan_ids: planIds, p_pausa: pausaSeg });
  return leerCorrida(supabase, z.coerce.number().int().parse(id));
}

export async function cancelarCorrida(supabase: SupabaseClient, id: number): Promise<CorridaGrt> {
  await llamarRpc(supabase, "planificar_grt_cancelar", { p_corrida: id });
  return leerCorrida(supabase, id);
}

/**
 * Tiempo de envíos de un tramo de un plan AWADA dentro de un pedido a `siguiente` (maxDuration 300 s): pasado esto no se
 * empieza otra ola. Una ola lleva envío + espera + relectura de la grilla, así que queda margen para la última.
 */
const LIMITE_TRAMO_AWADA_MS = 180_000;

/** Progreso guardado de un plan AWADA en curso; vacío o ilegible = empezar de cero (lo seguro: no da nada por hecho). */
const ProgresoAwadaSchema = z.object({
  sinSurtir: z.record(z.string(), z.number().int().min(0)).default({}),
  conFalla: z.array(z.string()).default([]),
  enviadas: z.array(z.string()).default([]),
  fallas: z.number().int().min(0).default(0),
  detalle: z.array(z.string()).default([]),
  avisos: z.array(z.string()).default([]),
  sinStock: z.array(z.string()).default([]),
});
function progresoDe(valor: unknown): ProgresoAwada {
  const r = ProgresoAwadaSchema.safeParse(valor ?? {});
  return r.success ? r.data : PROGRESO_VACIO;
}

const TomarRowSchema = z.array(z.object({ plan_id: z.number().int().nullable(), ocupado: z.boolean(), fallas_seguidas: z.number().int() }));

/** Deps reales contra el WMS (cuenta de planificación). El único envío es el submit de "Planificar picking consolidado". */
function depsWms(sesion: SesionWms): DepsEjecucion {
  return {
    estadoLineas: async (desde, tipo) => leerGrilla(sesion, desde ?? fechaHaceDias(DIAS_LECTURA), tipo),
    sectoresSugeridos: () => leerSectoresSugeridos(sesion),
    enviar: async (form) => ({ status: 200, cuerpo: await sesion.escribirFormTexto("wms/planificar_picking_grupo_tienda", form) }),
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  };
}

/**
 * Ejecuta el siguiente plan pendiente de la corrida: lo toma (nadie más lo ejecuta), lo manda al WMS subola por
 * subola verificando antes y después, y guarda el resultado. Sin planes libres devuelve `plan: null`.
 */
export async function ejecutarSiguiente(supabase: SupabaseClient, corridaId: number) {
  const tomado = TomarRowSchema.parse(await llamarRpc(supabase, "planificar_grt_tomar", { p_corrida: corridaId }))[0];
  if (!tomado?.plan_id) {
    const corrida = await leerCorrida(supabase, corridaId);
    return { corrida, plan: null, continuar: corrida.estado === "en_curso" && tomado?.ocupado === true };
  }
  const [row, antes] = await Promise.all([leerPlanRow(supabase, tomado.plan_id), leerCorrida(supabase, corridaId)]);

  // Las fallas seguidas de planes anteriores cuentan para cortar a mitad de este plan.
  const enviados: ("ok" | "error")[] = Array.from({ length: tomado.fallas_seguidas }, () => "error" as const);
  const previos = enviados.length;
  let r: { resultado: ResultadoPlan | "parcial"; mensaje: string; planificadas: ClaveLinea[]; envios: number; progreso?: ProgresoAwada };
  try {
    const sesion = await abrirSesionPlanificacion();
    const deps = depsWms(sesion);
    if (row.unidades_por_ola !== null) {
      // AWADA: una ola del WMS por (subola, ola), leyendo la grilla antes y después de cada una. Puede tener muchas
      // olas: se mandan las que entran en LIMITE_TRAMO_AWADA_MS y el plan sigue en el próximo pedido.
      const plan: PlanAwadaEjecutable = {
        nombre: row.nombre,
        tipo: row.tipo_orden,
        sectorIds: row.sector_id ? [row.sector_id] : [],
        pickerId: row.picker_id,
        lineas: row.lineas,
        olas: row.olas ?? [],
        pickeados: row.pickeados,
      };
      r = await ejecutarOlasAwada(plan, { ...deps, ahora: () => Date.now() }, {
        enviados,
        pausaSeg: antes.pausaSeg,
        limiteMs: LIMITE_TRAMO_AWADA_MS,
        progreso: progresoDe(row.progreso),
      });
    } else {
      const plan: PlanEjecutable = {
        nombre: row.nombre,
        nombreCalPerf: row.nombre_cal_perf,
        unaSolaOla: row.una_sola_ola,
        tipo: row.tipo_orden,
        sectorIds: row.sector_id ? [row.sector_id] : null,
        pickerId: row.picker_id,
        lineas: row.lineas,
        pickeados: row.pickeados,
      };
      // La pausa de la corrida también separa los envíos de las subolas de un mismo plan (como el Agente del Panel).
      r = await ejecutarPlan(plan, deps, { enviados, pausaSeg: antes.pausaSeg });
    }
  } catch (err) {
    // Sin sesión del WMS (o caída) antes de enviar: el plan queda con error y sus líneas se liberan.
    r = { resultado: "error", mensaje: `No se pudo planificar: ${err instanceof Error ? err.message : String(err)}`, planificadas: [], envios: 0 };
  }
  if (r.resultado === "parcial") {
    // Tramo terminado sin errores: el plan queda pendiente (suelto) y el próximo `siguiente` lo retoma.
    await llamarRpc(supabase, "planificar_grt_avance", {
      p_plan: row.id,
      p_mensaje: r.mensaje,
      p_envios: enviados.slice(previos),
      p_progreso: r.progreso ?? {},
    });
  } else {
    await llamarRpc(supabase, "planificar_grt_resultado", {
      p_plan: row.id,
      p_resultado: r.resultado,
      p_mensaje: r.mensaje,
      p_planificadas: r.planificadas,
      p_envios: enviados.slice(previos),
    });
  }
  const [corrida, actualizado] = await Promise.all([leerCorrida(supabase, corridaId), leerPlanRow(supabase, row.id)]);
  return { corrida, plan: aPlan(actualizado), continuar: corrida.estado === "en_curso" };
}
