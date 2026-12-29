// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { faltaPacking } from "@/lib/expedicion/guias";
import { leerConfig, leerGrupos, puedeGuias } from "@/lib/expedicion/guiasServidor";
import { agruparLocales, bultosDeGuia, nombreDeCliente, totalesEnvios } from "@/lib/expedicion/hojas";
import { enTandas } from "@/lib/maestros/lote";
import { ErrorSupabase, leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { fechaHaceDias } from "@/lib/wms/paginar";
import type { Sesion } from "@/schemas/auth/permisos";
import { ESTADO_COT_OK } from "@/schemas/expedicion/guias";
import {
  claveEnvio,
  DIAS_RECIENTES,
  ErrorHojasSchema,
  EstadoHojaSchema,
  GuardarHojaResponseSchema,
  MAX_HOJAS,
  type DespachadosResponse,
  type DetalleHojaResponse,
  type DisponiblesResponse,
  type Envio,
  type GuardarHojaBody,
  type GuardarHojaResponse,
  type HojasResponse,
  type InterlocalDespachado,
} from "@/schemas/expedicion/hojasRuta";
import { ETIQUETA_MARCA, MarcaInterlocalSchema, TipoEnvioSchema } from "@/schemas/expedicion/interlocales";

/**
 * Lógica de servidor de Expedición › Hoja de Ruta e Histórico Despachados (contrato src/schemas/expedicion/hojasRuta.ts).
 * Lecturas con el cliente del usuario (RLS); escrituras solo por las RPC `expedicion_hoja_*`.
 */

/** Códigos por consulta `.in()`: van en la URL. */
const CODIGOS_POR_TANDA = 100;

/* ---------------- Errores ---------------- */

type CuerpoError = z.infer<typeof ErrorHojasSchema>;
type CodigoError = CuerpoError["error"];

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  CONFLICTO: 409,
  ERROR: 500,
};

/** Error esperado, con mensaje para el usuario. */
class ErrorHojas extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorHojas";
    this.codigo = codigo;
  }
}

export function responderErrorHojas(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>(
    { error, mensaje },
    { status: STATUS[error], headers: { "Cache-Control": "no-store" } },
  );
}

export const sinPermisoHojas = (): Response =>
  responderErrorHojas("SIN_PERMISO", "No tenés permiso para usar Hoja de Ruta.");

/** Errores que levantan las RPC, con el motivo en `detail`. */
function deRpc(err: ErrorSupabase): Response | null {
  const detalle = err.details?.trim();
  if (err.code === "42501") return responderErrorHojas("SIN_PERMISO", detalle || "No tenés permiso para esta acción.");
  if (err.code === "22023") return responderErrorHojas("INVALIDO", detalle || "Datos inválidos.");
  if (err.code === "P0002") return responderErrorHojas("NO_ENCONTRADO", detalle || "No existe la hoja de ruta.");
  if (err.code === "P0001" && err.menciona("CONFLICTO")) {
    return responderErrorHojas("CONFLICTO", detalle || "La hoja cambió. Actualizá y probá de nuevo.");
  }
  return null;
}

/** Cualquier excepción → respuesta de error del contrato (inesperadas → 500, logueadas). */
export function responderExcepcionHojas(contexto: string, err: unknown): Response {
  if (err instanceof ErrorHojas) return responderErrorHojas(err.codigo, err.message);
  const respuesta = err instanceof ErrorSupabase ? deRpc(err) : null;
  if (respuesta) return respuesta;
  console.error(`[expedicion] ${contexto}:`, err);
  return responderErrorHojas("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

/* ---------------- Permisos ---------------- */

export const puedeUsarHojas = (s: Sesion): boolean => puedeGuias(s, "expedicion.hoja_ruta");
export const puedeVerDespachados = (s: Sesion): boolean => puedeGuias(s, "expedicion.historico_despachados");

/* ---------------- Filas crudas (snake_case) ---------------- */

const textoONada = z
  .string()
  .nullable()
  .transform((v) => v ?? "");

const COLUMNAS_INTERLOCAL =
  "id, movimiento, marca, origen_codigo, origen_nombre, destino_codigo, destino_nombre, observaciones, bultos, creado_en";
const FilaInterlocalSchema = z.object({
  id: z.number().int(),
  movimiento: z.string(),
  marca: MarcaInterlocalSchema.nullable(),
  origen_codigo: z.string(),
  origen_nombre: textoONada,
  destino_codigo: z.string(),
  destino_nombre: textoONada,
  observaciones: z.string().nullable(),
  bultos: z.number().int(),
  creado_en: z.string(),
});
type FilaInterlocal = z.infer<typeof FilaInterlocalSchema>;

const COLUMNAS_GUIA =
  "cab_id, numero, tipo, cliente, cliente_codigo, cajas, packing_cajas, bultos_insumos, bultos_producto, creada_en";
const FilaGuiaSchema = z.object({
  cab_id: z.number().int(),
  numero: z.number().int(),
  tipo: z.string(),
  cliente: z.string(),
  cliente_codigo: z.string().nullable(),
  cajas: z.number().int(),
  packing_cajas: z.number().int().nullable(),
  bultos_insumos: z.number().int().nullable(),
  bultos_producto: z.number().int().nullable(),
  creada_en: z.string(),
});
type FilaGuia = z.infer<typeof FilaGuiaSchema>;

// expedicion_hoja_bloqueo es una columna calculada por la base.
const COLUMNAS_HOJA =
  "id, version, fecha, local_codigo, local_nombre, estado, transporte, patente, chofer, creado_por_nombre, creado_en, " +
  "impresa_por_nombre, impresa_en, expedicion_hoja_bloqueo, " +
  `expedicion_hojas_ruta_items(orden, expedicion_interlocales(${COLUMNAS_INTERLOCAL}), expedicion_guias(${COLUMNAS_GUIA}))`;
const FilaHojaSchema = z.object({
  id: z.number().int(),
  version: z.number().int(),
  fecha: z.string(),
  local_codigo: z.string(),
  local_nombre: textoONada,
  estado: EstadoHojaSchema,
  transporte: z.string().nullable(),
  patente: z.string().nullable(),
  chofer: z.string().nullable(),
  creado_por_nombre: z.string().nullable(),
  creado_en: z.string(),
  impresa_por_nombre: z.string().nullable(),
  impresa_en: z.string().nullable(),
  expedicion_hoja_bloqueo: z.string().nullable(),
  expedicion_hojas_ruta_items: z.array(
    z.object({
      orden: z.number().int(),
      expedicion_interlocales: FilaInterlocalSchema.nullable(),
      expedicion_guias: FilaGuiaSchema.nullable(),
    }),
  ),
});
type FilaHoja = z.infer<typeof FilaHojaSchema>;

/* ---------------- Mapeo ---------------- */

/** Medianoche argentina de hace DIAS_RECIENTES días. */
const inicioRecientes = (): string => `${fechaHaceDias(DIAS_RECIENTES)}T00:00:00-03:00`;

const envioDeInterlocal = (f: FilaInterlocal, incluido: boolean): Envio => ({
  tipo: "interlocal",
  id: f.id,
  referencia: f.movimiento,
  origen: `${f.origen_codigo} ${f.origen_nombre}`.trim(),
  detalle: f.marca && ETIQUETA_MARCA[f.marca],
  observaciones: f.observaciones,
  producto: f.bultos,
  insumos: 0,
  sinSeparar: false,
  creadoEn: f.creado_en,
  reciente: true,
  incluido,
});

function envioDeGuia(f: FilaGuia, incluido: boolean): Envio {
  const sinSeparar = faltaPacking(f);
  return {
    tipo: "guia",
    id: f.cab_id,
    referencia: String(f.numero),
    origen: "CD",
    detalle: f.tipo,
    observaciones: null,
    ...bultosDeGuia(f, sinSeparar),
    sinSeparar,
    creadoEn: f.creada_en,
    reciente: Date.parse(f.creada_en) >= Date.parse(inicioRecientes()),
    incluido,
  };
}

function detalleDeHoja(f: FilaHoja): DetalleHojaResponse {
  const envios = f.expedicion_hojas_ruta_items
    .sort((a, b) => a.orden - b.orden)
    .map((i) => {
      if (i.expedicion_interlocales) return envioDeInterlocal(i.expedicion_interlocales, true);
      if (i.expedicion_guias) return envioDeGuia(i.expedicion_guias, true);
      // Mejor fallar que imprimir una hoja incompleta.
      throw new Error(`Hoja ${f.id}: no se pudo leer el envío ${i.orden} (¿falta un permiso de lectura?).`);
    });
  return {
    hoja: {
      id: f.id,
      version: f.version,
      fecha: f.fecha,
      local: { codigo: f.local_codigo, nombre: f.local_nombre },
      estado: f.estado,
      envios: envios.length,
      bultos: totalesEnvios(envios).bultos,
      transporte: f.transporte,
      patente: f.patente,
      chofer: f.chofer,
      creadaPor: f.creado_por_nombre,
      creadaEn: f.creado_en,
      impresaPor: f.impresa_por_nombre,
      impresaEn: f.impresa_en,
      bloqueo: f.expedicion_hoja_bloqueo,
    },
    envios,
  };
}

/* ---------------- Lecturas ---------------- */

/** Interlocales pendientes, de un local o de todos; los más viejos primero. */
const leerInterlocales = (supabase: SupabaseClient, local?: string): Promise<FilaInterlocal[]> =>
  leerPaginado("expedicion_interlocales", FilaInterlocalSchema, (d, h) => {
    const consulta = supabase.from("expedicion_interlocales").select(COLUMNAS_INTERLOCAL).eq("estado", "pendiente");
    return (local === undefined ? consulta : consulta.eq("destino_codigo", local)).order("creado_en").order("id").range(d, h);
  });

/** Guías libres y sin COT: todas las de un local, o las recientes de todos; las más viejas primero. */
const leerGuiasLibres = (supabase: SupabaseClient, local?: string): Promise<FilaGuia[]> =>
  leerPaginado("expedicion_guias", FilaGuiaSchema, (d, h) => {
    const consulta = supabase
      .from("expedicion_guias")
      .select(COLUMNAS_GUIA)
      .eq("activa", true)
      .is("hoja_id", null)
      .neq("estado", ESTADO_COT_OK);
    return (
      local === undefined
        ? consulta.not("cliente_codigo", "is", null).gte("creada_en", inicioRecientes())
        : consulta.eq("cliente_codigo", local)
    )
      .order("creada_en")
      .order("cab_id")
      .range(d, h);
  });

async function leerNombres(supabase: SupabaseClient, codigos: readonly string[]): Promise<Map<string, string>> {
  const tandas = await Promise.all(
    enTandas(codigos, CODIGOS_POR_TANDA).map(async (tanda) => {
      const { data, error } = await supabase.from("clientes").select("codigo, nombre").in("codigo", tanda);
      if (error) throw new ErrorSupabase("leer clientes", error);
      return z.array(z.object({ codigo: z.string(), nombre: textoONada })).parse(data ?? []);
    }),
  );
  return new Map(tandas.flat().map((c) => [c.codigo, c.nombre]));
}

async function leerUltimasHojas(supabase: SupabaseClient): Promise<FilaHoja[]> {
  const { data, error } = await supabase
    .from("expedicion_hojas_ruta")
    .select(COLUMNAS_HOJA)
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false })
    .limit(MAX_HOJAS);
  if (error) throw new ErrorSupabase("leer expedicion_hojas_ruta", error);
  return z.array(FilaHojaSchema).parse(data ?? []);
}

export async function leerDetalleHoja(supabase: SupabaseClient, id: number): Promise<DetalleHojaResponse> {
  const { data, error } = await supabase.from("expedicion_hojas_ruta").select(COLUMNAS_HOJA).eq("id", id).maybeSingle();
  if (error) throw new ErrorSupabase("leer expedicion_hojas_ruta", error);
  if (!data) throw new ErrorHojas("NO_ENCONTRADO", "No existe la hoja de ruta.");
  return detalleDeHoja(FilaHojaSchema.parse(data));
}

export async function leerHojas(supabase: SupabaseClient): Promise<HojasResponse> {
  const [interlocales, guias, hojas, grupos, config] = await Promise.all([
    leerInterlocales(supabase),
    leerGuiasLibres(supabase),
    leerUltimasHojas(supabase),
    leerGrupos(supabase),
    leerConfig(supabase),
  ]);
  const pendientes = [
    ...interlocales.map((i) => ({ codigo: i.destino_codigo, nombre: i.destino_nombre, bultos: i.bultos })),
    ...guias.flatMap((g) => {
      if (g.cliente_codigo === null) return [];
      const { producto, insumos } = bultosDeGuia(g, faltaPacking(g));
      return [{ codigo: g.cliente_codigo, nombre: nombreDeCliente(g.cliente, g.cliente_codigo), bultos: producto + insumos }];
    }),
  ];
  const nombres = await leerNombres(supabase, [...new Set(pendientes.map((p) => p.codigo))]);
  return {
    locales: agruparLocales(pendientes, nombres, grupos),
    hojas: hojas.map((h) => detalleDeHoja(h).hoja),
    actualizadoEn: config.actualizado_en,
  };
}

export async function leerDisponibles(
  supabase: SupabaseClient,
  local: string,
  hojaId: number | undefined,
): Promise<DisponiblesResponse> {
  const [interlocales, guias, nombres, grupos, detalle] = await Promise.all([
    leerInterlocales(supabase, local),
    leerGuiasLibres(supabase, local),
    leerNombres(supabase, [local]),
    leerGrupos(supabase),
    hojaId === undefined ? null : leerDetalleHoja(supabase, hojaId),
  ]);
  if (detalle && detalle.hoja.local.codigo !== local) {
    throw new ErrorHojas("NO_ENCONTRADO", "La hoja de ruta no es de ese local.");
  }
  // Los envíos de una anulada ya están libres (o en otra hoja): no se puede modificar.
  if (detalle?.hoja.estado === "anulada") throw new ErrorHojas("CONFLICTO", "La hoja está anulada.");

  const envios = new Map<string, Envio>();
  for (const i of interlocales) envios.set(`interlocal:${i.id}`, envioDeInterlocal(i, false));
  for (const g of guias) envios.set(`guia:${g.cab_id}`, envioDeGuia(g, false));
  for (const e of detalle?.envios ?? []) envios.set(claveEnvio(e), e);

  const guia = guias[0];
  const nombre =
    nombres.get(local) ||
    detalle?.hoja.local.nombre ||
    interlocales.find((i) => i.destino_nombre)?.destino_nombre ||
    (guia ? nombreDeCliente(guia.cliente, local) : "");
  return {
    local: { codigo: local, nombre },
    grupos: grupos.get(local) ?? [],
    envios: [...envios.values()].sort((a, b) =>
      a.tipo === b.tipo ? Date.parse(a.creadoEn) - Date.parse(b.creadoEn) || a.id - b.id : a.tipo === "interlocal" ? -1 : 1,
    ),
  };
}

/* ---------------- Escrituras (RPC) ---------------- */

/** Alta (`edicion` null) o modificación. */
export async function guardarHoja(
  supabase: SupabaseClient,
  edicion: { id: number; version: number } | null,
  datos: GuardarHojaBody,
): Promise<GuardarHojaResponse> {
  const data = await llamarRpc(supabase, "expedicion_hoja_guardar", {
    p_id: edicion?.id ?? null,
    p_version: edicion?.version ?? null,
    p_datos: datos,
  });
  return GuardarHojaResponseSchema.parse(data);
}

export async function imprimirHoja(supabase: SupabaseClient, id: number, version: number): Promise<void> {
  await llamarRpc(supabase, "expedicion_hoja_imprimir", { p_id: id, p_version: version });
}

export async function anularHoja(supabase: SupabaseClient, id: number, version: number): Promise<void> {
  await llamarRpc(supabase, "expedicion_hoja_anular", { p_id: id, p_version: version });
}

/* ---------------- Histórico Despachados ---------------- */

// Este permiso no lee ítems de hojas ni guías: solo el interlocal, sus etiquetas y la cabecera de la hoja.
const COLUMNAS_DESPACHADO =
  "id, movimiento, remito, tipo, fecha, marca, origen_codigo, origen_nombre, destino_codigo, destino_nombre, observaciones, " +
  "bultos, creado_por_nombre, creado_en, expedicion_interlocales_etiquetas(codigo, orden), " +
  "hoja:expedicion_hojas_ruta!expedicion_interlocales_hoja_id_fkey(id, impresa_en)";
const FilaDespachadoSchema = z
  .object({
    id: z.number().int(),
    movimiento: z.string(),
    remito: z.string().nullable(),
    tipo: TipoEnvioSchema,
    fecha: z.string(),
    marca: MarcaInterlocalSchema.nullable(),
    origen_codigo: z.string(),
    origen_nombre: textoONada,
    destino_codigo: z.string(),
    destino_nombre: textoONada,
    observaciones: z.string().nullable(),
    bultos: z.number().int(),
    creado_por_nombre: z.string().nullable(),
    creado_en: z.string(),
    expedicion_interlocales_etiquetas: z.array(z.object({ codigo: z.string(), orden: z.number().int() })),
    hoja: z.object({ id: z.number().int(), impresa_en: z.string().nullable() }).nullable(),
  })
  .transform(
    (f): InterlocalDespachado => ({
      id: f.id,
      movimiento: f.movimiento,
      remito: f.remito,
      tipo: f.tipo,
      fecha: f.fecha,
      marca: f.marca,
      origen: { codigo: f.origen_codigo, nombre: f.origen_nombre },
      destino: { codigo: f.destino_codigo, nombre: f.destino_nombre },
      observaciones: f.observaciones,
      bultos: f.bultos,
      etiquetas: f.expedicion_interlocales_etiquetas.sort((a, b) => a.orden - b.orden).map((e) => e.codigo),
      creadoPor: f.creado_por_nombre,
      creadoEn: f.creado_en,
      hoja: f.hoja && { id: f.hoja.id, impresaEn: f.hoja.impresa_en },
    }),
  );

export async function leerDespachados(supabase: SupabaseClient, desde: string, hasta: string): Promise<DespachadosResponse> {
  const interlocales = await leerPaginado("expedicion_interlocales (despachados)", FilaDespachadoSchema, (d, h) =>
    supabase
      .from("expedicion_interlocales")
      .select(COLUMNAS_DESPACHADO)
      .eq("estado", "despachado")
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .range(d, h),
  );
  return { interlocales };
}
