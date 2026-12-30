// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import {
  faltaPacking,
  filasDeGuias,
  formPdf,
  GuiasCabWmsSchema,
  parsearPacking,
  unirPdfs,
  type CajaSku,
  type GuiasCabWms,
} from "@/lib/expedicion/guias";
import { ErrorSupabase, leerPaginado, llamarRpc, NombreEmbebidoSchema } from "@/lib/maestros/supabase";
import { aplicarTemporal } from "@/lib/maestros/temporales";
import { leerTemporalVigente } from "@/lib/maestros/temporalesServidor";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, WmsError, type SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias } from "@/lib/wms/paginar";
import type { Permiso, Sesion } from "@/schemas/auth/permisos";
import {
  ErrorGuiasSchema,
  llevaRemito,
  MAX_IMPRESAS,
  type ActualizarGuiasResponse,
  type Guia,
  type GuiasResponse,
  type PdfGuiasBody,
  type ResultadoGuiasBody,
  type VistaGuias,
} from "@/schemas/expedicion/guias";

/**
 * Lógica de servidor de Expedición › Para imprimir y Guías impresas (contrato src/schemas/expedicion/guias.ts).
 * Lecturas con el cliente del usuario (RLS); escrituras solo por las RPC `expedicion_guias_*`.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

/** Días hacia atrás que se releen en cada actualización. */
const DIAS_VENTANA = 30;
/** Tope de filas de despacho/find_by_cab: si llegan justas, la lectura quedó cortada. */
const LIMITE_FILAS = 5000;
const PACKING_EN_PARALELO = 6;
/** Desde el inicio de la actualización: pasado esto no se piden más packing lists. */
const LIMITE_PACKING_MS = 45_000;
const PACKING_POR_LOTE = 50;
const PDF_EN_PARALELO = 4;
/** Topes de cada lectura (con sus reintentos), para terminar dentro de los 120 s de la ruta. */
const TOPE_GUIAS_MS = 60_000;
const TOPE_LECTURA_MS = 20_000;

/* ---------------- Errores y respuestas ---------------- */

type CuerpoError = z.infer<typeof ErrorGuiasSchema>;
type CodigoError = CuerpoError["error"];
type CodigoEsperado = Exclude<CodigoError, "NO_AUTENTICADO" | "WMS" | "ERROR">;

/** Error esperado que la ruta traduce a 400/403/404/409. */
export class ErrorGuias extends Error {
  readonly codigo: CodigoEsperado;

  constructor(codigo: CodigoEsperado, mensaje: string) {
    super(mensaje);
    this.name = "ErrorGuias";
    this.codigo = codigo;
  }
}

const STATUS: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  INVALIDO: 400,
  NO_ENCONTRADO: 404,
  YA_IMPRESA: 409,
  WMS: 502,
  ERROR: 500,
};
const MENSAJE_SIN_PERMISO = "No tenés permiso para esta acción de Expedición.";

export function responderErrorGuias(error: CodigoError, mensaje: string): Response {
  return NextResponse.json<CuerpoError>({ error, mensaje }, { status: STATUS[error], headers: SIN_CACHE });
}

export const sinPermisoGuias = (): Response => responderErrorGuias("SIN_PERMISO", MENSAJE_SIN_PERMISO);

/** Errores que levantan las RPC (42501/22023/P0002, con el motivo en `detail`). */
function deRpc(err: ErrorSupabase): Response | null {
  const detalle = err.details?.trim();
  if (err.code === "42501") return sinPermisoGuias();
  if (err.code === "22023") return responderErrorGuias("INVALIDO", detalle || "Datos inválidos.");
  if (err.code === "P0002") return responderErrorGuias("NO_ENCONTRADO", detalle || "No se encontró la guía.");
  return null;
}

/** Cualquier excepción → respuesta de error del contrato. Del WMS se registra solo el mensaje. */
export function responderExcepcionGuias(contexto: string, err: unknown): Response {
  if (err instanceof ErrorGuias) return responderErrorGuias(err.codigo, err.message);
  if (err instanceof WmsError) {
    console.error(`[expedicion] ${contexto}: ${err.codigo}: ${err.message}`);
    return responderErrorGuias("WMS", err.message);
  }
  const respuesta = err instanceof ErrorSupabase ? deRpc(err) : null;
  if (respuesta) return respuesta;
  console.error(`[expedicion] ${contexto}:`, err);
  return responderErrorGuias("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.");
}

/** Valida la respuesta con el schema del contrato; fuera de contrato → 500 ERROR. */
export function responderGuias<S extends z.ZodType>(contexto: string, schema: S, cuerpo: z.input<S>): Response {
  const r = schema.safeParse(cuerpo);
  if (!r.success) {
    console.error(`[expedicion] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(r.error));
    return responderErrorGuias("ERROR", "Los datos leídos no cumplen el contrato esperado.");
  }
  return NextResponse.json(r.data, { status: 200, headers: SIN_CACHE });
}

/** Body JSON validado; inválido → 400 INVALIDO con el primer mensaje de Zod. */
export async function leerCuerpoGuias<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; valor: z.output<S> } | { ok: false; respuesta: Response }> {
  let json: unknown;
  try {
    json = (await req.json()) as unknown;
  } catch {
    return { ok: false, respuesta: responderErrorGuias("INVALIDO", "El cuerpo no es JSON válido.") };
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    return { ok: false, respuesta: responderErrorGuias("INVALIDO", r.error.issues[0]?.message ?? "Datos inválidos.") };
  }
  return { ok: true, valor: r.data };
}

/** Admin o `permiso` en alguna marca (mismo criterio que `tiene_permiso_alguna` en SQL). */
export const puedeGuias = (sesion: Sesion, permiso: Permiso): boolean => sesion.esAdmin || puede(sesion, permiso);

/* ---------------- Filas de la base ---------------- */

const COLUMNAS_GUIA =
  "cab_id, numero, tipo, cliente, cliente_codigo, transporte, estado, cajas, unidades, creada_en, activa, " +
  "bultos_insumos, bultos_producto, packing_cajas, impresa_en, impresa_por, a_mano, veces, ultimo_error";

const FilaGuiaSchema = z.object({
  cab_id: z.number().int(),
  numero: z.number().int(),
  tipo: z.string(),
  cliente: z.string(),
  cliente_codigo: z.string().nullable(),
  transporte: z.string().nullable(),
  estado: z.string(),
  cajas: z.number().int(),
  unidades: z.number().int(),
  creada_en: z.string(),
  activa: z.boolean(),
  bultos_insumos: z.number().int().nullable(),
  bultos_producto: z.number().int().nullable(),
  packing_cajas: z.number().int().nullable(),
  impresa_en: z.string().nullable(),
  impresa_por: z.string().nullable(),
  a_mano: z.boolean(),
  veces: z.number().int(),
  ultimo_error: z.string().nullable(),
});
type FilaGuiaDb = z.infer<typeof FilaGuiaSchema>;

const CopiasSchema = z.record(z.string(), z.number().int().positive());
type Copias = z.infer<typeof CopiasSchema>;

const ConfigSchema = z.object({
  desde: z.iso.date(),
  copias: CopiasSchema.nullable().transform((c): Copias => c ?? {}),
  actualizado_en: z.string().nullable(),
});

const MiembroSchema = z.object({ codigo_cliente: z.string(), grupos_clientes: NombreEmbebidoSchema });

/** timestamptz de PostgREST → ISO con Z. */
const iso = (v: string): string => new Date(v).toISOString();

export async function leerConfig(supabase: SupabaseClient): Promise<z.infer<typeof ConfigSchema>> {
  const { data, error } = await supabase
    .from("expedicion_guias_config")
    .select("desde, copias, actualizado_en")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer expedicion_guias_config", error);
  if (!data) throw new Error("expedicion_guias_config: no hay fila (¿falta la migración o el permiso?).");
  return ConfigSchema.parse(data);
}

/** Activas y sin imprimir, más nuevas primero. */
const leerSinImprimir = (supabase: SupabaseClient): Promise<FilaGuiaDb[]> =>
  leerPaginado("expedicion_guias", FilaGuiaSchema, (d, h) =>
    supabase
      .from("expedicion_guias")
      .select(COLUMNAS_GUIA)
      .eq("activa", true)
      .is("impresa_en", null)
      .order("creada_en", { ascending: false })
      .order("cab_id", { ascending: false })
      .range(d, h),
  );

/** PROPIO activas sin imprimir o de la ventana: Hoja de Ruta también necesita el packing list de las impresas. */
const leerPropias = (supabase: SupabaseClient): Promise<FilaGuiaDb[]> =>
  leerPaginado("expedicion_guias", FilaGuiaSchema, (d, h) =>
    supabase
      .from("expedicion_guias")
      .select(COLUMNAS_GUIA)
      .eq("activa", true)
      .eq("tipo", "PROPIO")
      .or(`impresa_en.is.null,creada_en.gte.${fechaHaceDias(DIAS_VENTANA)}T00:00:00-03:00`)
      .order("creada_en", { ascending: false })
      .order("cab_id", { ascending: false })
      .range(d, h),
  );

async function leerImpresas(supabase: SupabaseClient): Promise<FilaGuiaDb[]> {
  const { data, error } = await supabase
    .from("expedicion_guias")
    .select(COLUMNAS_GUIA)
    .not("impresa_en", "is", null)
    .order("impresa_en", { ascending: false })
    .order("cab_id", { ascending: false })
    .limit(MAX_IMPRESAS);
  if (error) throw new ErrorSupabase("leer expedicion_guias (impresas)", error);
  return z.array(FilaGuiaSchema).parse(data ?? []);
}

async function contarImpresasHoy(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from("expedicion_guias")
    .select("cab_id", { count: "exact", head: true })
    .gte("impresa_en", `${hoyArgentina()}T00:00:00-03:00`);
  if (error) throw new ErrorSupabase("contar expedicion_guias", error);
  return count ?? 0;
}

/** Código de cliente → grupos que rigen hoy (con el temporal vigente). */
export async function leerGrupos(supabase: SupabaseClient): Promise<Map<string, string[]>> {
  const [miembros, temporal] = await Promise.all([
    leerPaginado("grupos_clientes_miembros", MiembroSchema, (d, h) =>
      supabase
        .from("grupos_clientes_miembros")
        .select("codigo_cliente, grupos_clientes(nombre)")
        .order("codigo_cliente")
        .order("grupo_id")
        .range(d, h),
    ),
    leerTemporalVigente(supabase),
  ]);
  const grupos = new Map<string, string[]>();
  for (const m of miembros) {
    if (!m.grupos_clientes) continue;
    const lista = grupos.get(m.codigo_cliente) ?? [];
    if (!lista.includes(m.grupos_clientes)) lista.push(m.grupos_clientes);
    grupos.set(m.codigo_cliente, lista);
  }
  return aplicarTemporal(grupos, temporal?.miembros ?? []);
}

/* ---------------- GET ---------------- */

/** Datos del GET. `puedeMarcar` lo agrega la ruta con la sesión. */
export async function leerGuias(supabase: SupabaseClient, vista: VistaGuias): Promise<Omit<GuiasResponse, "puedeMarcar">> {
  const [config, filas, grupos, impresasHoy] = await Promise.all([
    leerConfig(supabase),
    vista === "imprimir" ? leerSinImprimir(supabase) : leerImpresas(supabase),
    leerGrupos(supabase),
    contarImpresasHoy(supabase),
  ]);
  const guias = filas.map(
    (f): Guia => ({
      cabId: f.cab_id,
      numero: f.numero,
      tipo: f.tipo,
      cliente: f.cliente,
      grupos: f.cliente_codigo === null ? [] : (grupos.get(f.cliente_codigo) ?? []),
      transporte: f.transporte,
      estado: f.estado,
      cajas: f.cajas,
      unidades: f.unidades,
      bultosInsumos: f.bultos_insumos,
      bultosProducto: f.bultos_producto,
      creadaEn: iso(f.creada_en),
      copias: config.copias[f.tipo] ?? null,
      impresaEn: f.impresa_en === null ? null : iso(f.impresa_en),
      impresaPor: f.impresa_por,
      aMano: f.a_mano,
      veces: f.veces,
      ultimoError: f.ultimo_error,
    }),
  );
  return {
    guias,
    impresasHoy,
    desde: config.desde,
    actualizadoEn: config.actualizado_en === null ? null : iso(config.actualizado_en),
  };
}

/* ---------------- Actualizar desde el WMS ---------------- */

/** Rechaza si la lectura (con sus reintentos) no termina en `ms`. */
export function conTope<T>(que: string, ms: number, lectura: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new WmsError("WMS_ERROR", `${que}: el WMS tardó demasiado.`)), ms);
  });
  return Promise.race([lectura, tope]).finally(() => clearTimeout(reloj));
}

/** Procesa `items` de a `cuantos`; con el primer error (o si `seguir` da false) no toma más. */
export async function enParalelo<T>(
  items: readonly T[],
  cuantos: number,
  uno: (item: T, indice: number) => Promise<void>,
  seguir: () => boolean = () => true,
): Promise<void> {
  let siguiente = 0;
  let cortar = false;
  await Promise.all(
    Array.from({ length: Math.min(cuantos, items.length) }, async () => {
      while (!cortar && siguiente < items.length && seguir()) {
        const indice = siguiente++;
        try {
          await uno(items[indice] as T, indice);
        } catch (err) {
          cortar = true;
          throw err;
        }
      }
    }),
  );
}

async function leerGuiasWms(sesion: SesionWms, inicio: string): Promise<GuiasCabWms> {
  const params = new URLSearchParams({
    fecha_dd: inicio,
    fecha_hh: fechaHaceDias(-1),
    page: "1",
    start: "0",
    limit: String(LIMITE_FILAS),
  });
  const parsed = GuiasCabWmsSchema.safeParse(
    await conTope("Guías", TOPE_GUIAS_MS, sesion.getJson("despacho/find_by_cab", params)),
  );
  if (!parsed.success) {
    // Solo ruta y código: el detalle de Zod puede citar valores de la respuesta.
    const donde = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.code}`).join("; ");
    console.error(`[expedicion] despacho/find_by_cab fuera de formato: ${donde}`);
    throw new WmsError("WMS_ERROR", "Guías: el WMS respondió en un formato inesperado.");
  }
  if (parsed.data.length >= LIMITE_FILAS) {
    throw new WmsError("WMS_ERROR", "Guías: el WMS devolvió una lectura incompleta. No se cambió nada.");
  }
  return parsed.data;
}

const ParametroCopiasSchema = z.object({
  valor: z
    .union([z.string().trim().regex(/^\d+$/).transform(Number), z.number()])
    .pipe(z.number().int().min(1).max(10)),
});

/** Copias por tipo. La que falla se omite: queda la guardada. */
async function leerCopias(sesion: SesionWms, tipos: readonly string[]): Promise<Copias> {
  const copias: Copias = {};
  await Promise.all(
    tipos.map(async (tipo) => {
      const nombre = `CANT_GUIA_${tipo}`;
      try {
        const crudo = await conTope(nombre, TOPE_LECTURA_MS, sesion.getJson("parametro/find_by_nombre", new URLSearchParams({ nombre })));
        const parsed = ParametroCopiasSchema.safeParse(crudo);
        if (parsed.success) copias[tipo] = parsed.data.valor;
        else console.error(`[expedicion] ${nombre}: valor inesperado.`);
      } catch (err) {
        console.error(`[expedicion] ${nombre}: ${err instanceof Error ? err.message : "no se pudo leer."}`);
      }
    }),
  );
  return copias;
}

export type PackingLeido = { cab_id: number; cajas: number; cajas_sku: CajaSku[] };

/** Lee packing lists hasta `limite` (epoch ms). Los que fallan o vienen sin cajas se registran y no se devuelven. */
export async function leerPackings(
  sesion: SesionWms,
  guias: readonly { cab_id: number; numero: number; cajas: number }[],
  limite: number,
): Promise<PackingLeido[]> {
  const leidas: PackingLeido[] = [];
  let sesionCaida = false;
  await enParalelo(
    guias,
    PACKING_EN_PARALELO,
    async (g) => {
      try {
        const form = new URLSearchParams({ cabId: String(g.cab_id) });
        const cajasSku = parsearPacking(await conTope("Packing list", TOPE_LECTURA_MS, sesion.postCsv("despacho/packing_list", form)));
        if (cajasSku.length === 0) throw new WmsError("SIN_DATOS", "el packing list vino sin cajas.");
        leidas.push({ cab_id: g.cab_id, cajas: g.cajas, cajas_sku: cajasSku });
      } catch (err) {
        if (!(err instanceof WmsError)) throw err;
        if (err.codigo === "WMS_LOGIN") sesionCaida = true;
        console.error(`[expedicion] packing de la guía ${g.numero}: ${err.message}`);
      }
    },
    () => !sesionCaida && Date.now() < limite,
  );
  return leidas;
}

export async function guardarPackings(supabase: SupabaseClient, leidas: readonly PackingLeido[]): Promise<void> {
  for (let i = 0; i < leidas.length; i += PACKING_POR_LOTE) {
    await llamarRpc(supabase, "expedicion_guias_packing", { p_filas: leidas.slice(i, i + PACKING_POR_LOTE) });
  }
}

/** Lee los packing lists que faltan y los guarda. Devuelve cuántos quedaron sin leer. */
async function actualizarPacking(supabase: SupabaseClient, sesion: SesionWms, limite: number): Promise<number> {
  const pendientes = (await leerPropias(supabase)).filter(faltaPacking);
  const leidas = await leerPackings(sesion, pendientes, limite);
  await guardarPackings(supabase, leidas);
  return pendientes.length - leidas.length;
}

/** Lee las guías del WMS y actualiza la foto de `expedicion_guias`. */
export async function actualizarGuias(supabase: SupabaseClient): Promise<ActualizarGuiasResponse> {
  const limitePacking = Date.now() + LIMITE_PACKING_MS;
  const { desde } = await leerConfig(supabase);
  const haceVentana = fechaHaceDias(DIAS_VENTANA);
  const inicio = desde > haceVentana ? desde : haceVentana;

  const sesion = await abrirSesionWms();
  const crudas = await leerGuiasWms(sesion, inicio);
  // El primer día puede no haber guías todavía; con más días, vacío es una lectura fallida.
  if (crudas.length === 0 && inicio < hoyArgentina()) {
    throw new WmsError("SIN_DATOS", "El WMS no devolvió guías: no se cambió nada.");
  }
  const filas = filasDeGuias(crudas).filter((f) => hoyArgentina(new Date(f.creada_en)) >= desde);
  if (filas.length === 0) return { guias: 0, nuevas: 0, sinPacking: 0 };

  const copias = await leerCopias(sesion, [...new Set(filas.map((f) => f.tipo))]);
  const nuevas = z
    .number()
    .int()
    .parse(await llamarRpc(supabase, "expedicion_guias_guardar", { p_desde: inicio, p_filas: filas, p_copias: copias }));
  const sinPacking = await actualizarPacking(supabase, sesion, limitePacking);
  return { guias: filas.length, nuevas, sinPacking };
}

/* ---------------- PDF ---------------- */

export const nombrar = (numeros: readonly number[]): string =>
  numeros.length === 1 ? `la guía ${numeros[0]}` : `las guías ${numeros.join(", ")}`;

type GuiaAImprimir = { cabId: number; numero: number; tipo: string; copias: number };

/** Guías pedidas, en el orden recibido, ya validadas para imprimir. */
async function guiasAImprimir(supabase: SupabaseClient, body: PdfGuiasBody): Promise<GuiaAImprimir[]> {
  const [config, { data, error }] = await Promise.all([
    leerConfig(supabase),
    supabase.from("expedicion_guias").select(COLUMNAS_GUIA).in("cab_id", body.cabIds),
  ]);
  if (error) throw new ErrorSupabase("leer expedicion_guias (pdf)", error);
  const porId = new Map(z.array(FilaGuiaSchema).parse(data ?? []).map((f) => [f.cab_id, f]));

  const faltan = body.cabIds.filter((id) => !porId.has(id));
  if (faltan.length > 0) throw new ErrorGuias("NO_ENCONTRADO", `No se encontró ${nombrar(faltan)} (id interno).`);
  const filas = body.cabIds.flatMap((id) => porId.get(id) ?? []);

  const bajas = filas.filter((f) => !f.activa && f.impresa_en === null).map((f) => f.numero);
  if (bajas.length > 0) throw new ErrorGuias("NO_ENCONTRADO", `Ya no está en el WMS ${nombrar(bajas)}. Actualizá la lista.`);

  if (body.reimpresion) {
    // Reimprimir tiene otro permiso: no puede servir para imprimir por primera vez.
    const nunca = filas.filter((f) => f.impresa_en === null).map((f) => f.numero);
    if (nunca.length > 0) throw new ErrorGuias("INVALIDO", `Todavía no se imprimió ${nombrar(nunca)}: hacelo desde Para imprimir.`);
  } else {
    const impresas = filas.filter((f) => f.impresa_en !== null).map((f) => f.numero);
    if (impresas.length > 0) throw new ErrorGuias("YA_IMPRESA", `Ya se imprimió ${nombrar(impresas)}. Reimprimí desde Guías impresas.`);
  }

  return filas.map((f) => {
    const copias = config.copias[f.tipo];
    if (copias === undefined) {
      throw new ErrorGuias("INVALIDO", `Actualizá desde el WMS: faltan las copias de guía del tipo ${f.tipo}.`);
    }
    return { cabId: f.cab_id, numero: f.numero, tipo: f.tipo, copias };
  });
}

/** ¿Empieza con "%PDF"? */
const esPdf = (b: Uint8Array): boolean => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

async function pedirPdf(sesion: SesionWms, guia: GuiaAImprimir, parte: "guía" | "remito"): Promise<Uint8Array> {
  const donde = `Guía ${guia.numero} (${parte})`;
  try {
    // Remito siempre 1: con más, el PDF del WMS sale mal.
    const { bytes } =
      parte === "guía"
        ? await sesion.escribirFormArchivo("despacho/imprimir_guia_pdf", formPdf(guia.cabId, guia.copias))
        : await sesion.escribirFormArchivo("despacho/imprimir_remito_pdf", formPdf(guia.cabId, 1));
    if (!esPdf(bytes)) throw new WmsError("WMS_ERROR", "el WMS no devolvió un PDF.");
    return bytes;
  } catch (err) {
    if (err instanceof WmsError) throw new WmsError(err.codigo, `${donde}: ${err.message}`);
    throw err;
  }
}

/** Un solo PDF: por cada guía, sus copias y después sus remitos. */
export async function armarPdf(supabase: SupabaseClient, body: PdfGuiasBody): Promise<Uint8Array> {
  const guias = await guiasAImprimir(supabase, body);
  const sesion = await abrirSesionWms();
  const partes: Uint8Array[][] = guias.map(() => []);
  await enParalelo(guias, PDF_EN_PARALELO, async (guia, i) => {
    const docs = [await pedirPdf(sesion, guia, "guía")];
    if (llevaRemito(guia.tipo)) docs.push(await pedirPdf(sesion, guia, "remito"));
    partes[i] = docs;
  });
  try {
    return await unirPdfs(partes.flat());
  } catch (err) {
    throw new WmsError("WMS_ERROR", "No se pudieron unir los PDF que devolvió el WMS.", { cause: err });
  }
}

/* ---------------- Resultado ---------------- */

/** Registra cómo salió la impresión (o la marca manual). Devuelve cuántas guías registró. */
export async function registrarResultado(supabase: SupabaseClient, body: ResultadoGuiasBody): Promise<{ registradas: number }> {
  const data = await llamarRpc(supabase, "expedicion_guias_resultado", {
    p_cab_ids: body.cabIds,
    p_tipo: body.tipo,
    p_resultado: body.resultado,
    p_mensaje: body.mensaje,
  });
  return { registradas: z.number().int().parse(data) };
}
