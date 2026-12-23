// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { ErrorSupabase, leerPaginado, NombreEmbebidoSchema } from "@/lib/maestros/supabase";
import { esVigente } from "@/lib/maestros/temporales";
import { hoyArgentina } from "@/lib/reglas/ecom";
import type {
  ClienteBase,
  GrupoTemporalResumen,
  MiembroTemporal,
  TemporalActivoResponse,
  TemporalDetalleResponse,
  TemporalesResponse,
} from "@/schemas/maestros/temporales";

/**
 * Lecturas del maestro de grupos TEMPORAL (tablas grupos_temporales / grupos_temporales_miembros;
 * RLS select = lectores de No Ecom). Fechas `date` tal cual (YYYY-MM-DD); timestamptz tal cual los
 * devuelve PostgREST (ISO con offset), como el resto de los servidores de maestros.
 * `hoy` (YYYY-MM-DD, Argentina) es inyectable para tests.
 */

const COLUMNAS_TEMPORAL =
  "id, nombre, hasta, activo, activado_en, activado_por_email, creado_por_email, actualizado_en";

const TemporalRowSchema = z.object({
  id: z.string(),
  nombre: z.string(),
  hasta: z.string().nullable(),
  activo: z.boolean(),
  activado_en: z.string().nullable(),
  activado_por_email: z.string().nullable(),
  creado_por_email: z.string().nullable(),
  actualizado_en: z.string(),
});
type TemporalRow = z.infer<typeof TemporalRowSchema>;

const MiembroTemporalRowSchema = z.object({ codigo_cliente: z.string(), grupo: z.string() });
const MiembroConTemporalRowSchema = MiembroTemporalRowSchema.extend({ temporal_id: z.string() });
const ActivoRowSchema = z.object({ id: z.string(), nombre: z.string(), hasta: z.string().nullable() });
const GrupoRowSchema = z.object({ nombre: z.string() });
const MiembroBaseRowSchema = z.object({
  codigo_cliente: z.string(),
  grupos_clientes: NombreEmbebidoSchema,
});
const ClienteNombreRowSchema = z.object({ codigo: z.string().nullable(), nombre: z.string().nullable() });

const porTexto = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

function aResumen(r: TemporalRow, cambios: number, hoy: string): GrupoTemporalResumen {
  return {
    id: r.id,
    nombre: r.nombre,
    hasta: r.hasta,
    activo: r.activo,
    vigente: esVigente(r, hoy),
    cambios,
    activadoEn: r.activado_en,
    activadoPorEmail: r.activado_por_email,
    actualizadoEn: r.actualizado_en,
    creadoPorEmail: r.creado_por_email,
  };
}

/** Miembros (código → grupo) de un temporal, ordenados por código. */
export async function leerMiembrosTemporal(
  supabase: SupabaseClient,
  id: string,
): Promise<MiembroTemporal[]> {
  const filas = await leerPaginado("grupos_temporales_miembros", MiembroTemporalRowSchema, (d, h) =>
    supabase
      .from("grupos_temporales_miembros")
      .select("codigo_cliente, grupo")
      .eq("temporal_id", id)
      .order("codigo_cliente")
      .range(d, h),
  );
  return filas.map((f) => ({ codigoCliente: f.codigo_cliente, grupo: f.grupo }));
}

/** El temporal activo y vigente hoy (o null). Solo uno puede estar activo (índice único parcial). */
async function leerCabeceraVigente(
  supabase: SupabaseClient,
  hoy: string,
): Promise<z.infer<typeof ActivoRowSchema> | null> {
  const { data, error } = await supabase
    .from("grupos_temporales")
    .select("id, nombre, hasta")
    .eq("activo", true)
    .order("activado_en", { ascending: false, nullsFirst: false })
    .limit(5);
  if (error) throw new ErrorSupabase("leer grupos_temporales (activo)", error);
  const filas = z.array(ActivoRowSchema).parse(data ?? []);
  return filas.find((f) => esVigente({ activo: true, hasta: f.hasta }, hoy)) ?? null;
}

/**
 * Temporal vigente con sus miembros, para `cargarMaestros`. null si no hay ninguno vigente.
 * Cualquier error se propaga (nunca maestros parciales).
 */
export async function leerTemporalVigente(
  supabase: SupabaseClient,
  hoy: string = hoyArgentina(),
): Promise<{ id: string; nombre: string; miembros: MiembroTemporal[] } | null> {
  const cab = await leerCabeceraVigente(supabase, hoy);
  if (!cab) return null;
  return { id: cab.id, nombre: cab.nombre, miembros: await leerMiembrosTemporal(supabase, cab.id) };
}

/**
 * El temporal activado, aunque ya haya vencido, con el período en que rige: para resolver el grupo que tenía un pedido
 * en su fecha. Los desactivados no cuentan (no se guarda hasta cuándo rigieron).
 */
export async function leerTemporalConPeriodo(
  supabase: SupabaseClient,
): Promise<{ desde: string; hasta: string | null; miembros: MiembroTemporal[] } | null> {
  const { data, error } = await supabase
    .from("grupos_temporales")
    .select("id, hasta, activado_en")
    .eq("activo", true)
    .not("activado_en", "is", null)
    .order("activado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer grupos_temporales (período)", error);
  if (!data) return null;
  const cab = z.object({ id: z.string(), hasta: z.string().nullable(), activado_en: z.string() }).parse(data);
  return {
    desde: hoyArgentina(new Date(cab.activado_en)),
    hasta: cab.hasta,
    miembros: await leerMiembrosTemporal(supabase, cab.id),
  };
}

/** GET /api/admin/maestros/temporales — lista, grupos base y clientes base. */
export async function leerTemporales(
  supabase: SupabaseClient,
  hoy: string = hoyArgentina(),
): Promise<TemporalesResponse> {
  const [temporales, miembrosTemp, grupos, miembrosBase, clientes] = await Promise.all([
    leerPaginado("grupos_temporales", TemporalRowSchema, (d, h) =>
      supabase
        .from("grupos_temporales")
        .select(COLUMNAS_TEMPORAL)
        .order("activo", { ascending: false })
        .order("actualizado_en", { ascending: false })
        .order("id")
        .range(d, h),
    ),
    leerPaginado("grupos_temporales_miembros", MiembroConTemporalRowSchema, (d, h) =>
      supabase
        .from("grupos_temporales_miembros")
        .select("temporal_id, codigo_cliente, grupo")
        .order("temporal_id")
        .order("codigo_cliente")
        .range(d, h),
    ),
    leerPaginado("grupos_clientes", GrupoRowSchema, (d, h) =>
      supabase.from("grupos_clientes").select("nombre").order("nombre").range(d, h),
    ),
    leerPaginado("grupos_clientes_miembros", MiembroBaseRowSchema, (d, h) =>
      supabase
        .from("grupos_clientes_miembros")
        .select("codigo_cliente, grupos_clientes(nombre)")
        .order("codigo_cliente")
        .order("grupo_id")
        .range(d, h),
    ),
    leerPaginado("clientes", ClienteNombreRowSchema, (d, h) =>
      supabase.from("clientes").select("codigo, nombre").order("codigo").range(d, h),
    ),
  ]);

  const cambiosPorTemporal = new Map<string, number>();
  for (const m of miembrosTemp) {
    cambiosPorTemporal.set(m.temporal_id, (cambiosPorTemporal.get(m.temporal_id) ?? 0) + 1);
  }

  const nombrePorCodigo = new Map<string, string | null>();
  for (const c of clientes) {
    if (c.codigo) nombrePorCodigo.set(c.codigo, (c.nombre ?? "").trim() || null);
  }

  // Membresía base (un código puede estar en varios grupos) + códigos de los temporales.
  const gruposPorCodigo = new Map<string, string[]>();
  for (const m of miembrosBase) {
    const lista = gruposPorCodigo.get(m.codigo_cliente) ?? [];
    if (m.grupos_clientes && !lista.includes(m.grupos_clientes)) lista.push(m.grupos_clientes);
    gruposPorCodigo.set(m.codigo_cliente, lista);
  }
  for (const m of miembrosTemp) {
    if (!gruposPorCodigo.has(m.codigo_cliente)) gruposPorCodigo.set(m.codigo_cliente, []);
  }

  const base: ClienteBase[] = [...gruposPorCodigo]
    .map(([codigoCliente, gs]) => ({
      codigoCliente,
      clienteNombre: nombrePorCodigo.get(codigoCliente) ?? null,
      grupos: [...gs].sort(porTexto),
    }))
    .sort((a, b) => porTexto(a.codigoCliente, b.codigoCliente));

  return {
    temporales: temporales.map((t) => aResumen(t, cambiosPorTemporal.get(t.id) ?? 0, hoy)),
    grupos: [...new Set(grupos.map((g) => g.nombre))].sort(porTexto),
    base,
  };
}

/** GET ?id= — cabecera + miembros. null si no existe (o la RLS no lo deja ver). */
export async function leerDetalle(
  supabase: SupabaseClient,
  id: string,
  hoy: string = hoyArgentina(),
): Promise<TemporalDetalleResponse | null> {
  const [cab, miembros] = await Promise.all([
    supabase.from("grupos_temporales").select(COLUMNAS_TEMPORAL).eq("id", id).maybeSingle(),
    leerMiembrosTemporal(supabase, id),
  ]);
  if (cab.error) throw new ErrorSupabase("leer grupos_temporales", cab.error);
  if (!cab.data) return null;
  const fila = TemporalRowSchema.parse(cab.data);
  return { temporal: aResumen(fila, miembros.length, hoy), miembros };
}

async function contarMiembros(supabase: SupabaseClient, id: string): Promise<number> {
  const { count, error } = await supabase
    .from("grupos_temporales_miembros")
    .select("temporal_id", { count: "exact", head: true })
    .eq("temporal_id", id);
  if (error) throw new ErrorSupabase("contar grupos_temporales_miembros", error);
  return count ?? 0;
}

/** Cabecera de un temporal (para decidir el recálculo y armar mensajes). null si no existe. */
export async function leerCabeceraTemporal(
  supabase: SupabaseClient,
  id: string,
  hoy: string = hoyArgentina(),
): Promise<{ id: string; nombre: string; activo: boolean; hasta: string | null; vigente: boolean; cambios: number } | null> {
  const [cab, cambios] = await Promise.all([
    supabase.from("grupos_temporales").select("id, nombre, activo, hasta").eq("id", id).maybeSingle(),
    contarMiembros(supabase, id),
  ]);
  if (cab.error) throw new ErrorSupabase("leer grupos_temporales", cab.error);
  if (!cab.data) return null;
  const f = ActivoRowSchema.extend({ activo: z.boolean() }).parse(cab.data);
  return { ...f, vigente: esVigente(f, hoy), cambios };
}

/** GET /api/maestros/temporal-activo — el vigente con su cantidad de cambios, o null. */
export async function leerActivo(
  supabase: SupabaseClient,
  hoy: string = hoyArgentina(),
): Promise<TemporalActivoResponse> {
  const cab = await leerCabeceraVigente(supabase, hoy);
  if (!cab) return { activo: null };
  const cambios = await contarMiembros(supabase, cab.id);
  return { activo: { id: cab.id, nombre: cab.nombre, hasta: cab.hasta, cambios } };
}
