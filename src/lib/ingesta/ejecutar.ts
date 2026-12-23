// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { fmtEntero } from "@/lib/format";
import {
  FILTROS_ECOM,
  aFilaGrupoTienda,
  aFilaPedidoEcom,
  type TablaPedidos,
} from "@/lib/ingesta/mappers";
import { grupoPedidosDesdeGrupoTienda, tiendasDestinoDesdeGrupoTienda } from "@/lib/ingesta/desdeGrupoTienda";
import { desdeParaDias, etiquetaRango } from "@/lib/ingesta/rango";
import { cargarMaestros } from "@/lib/maestros/cargar";
import { derivarGrupoTienda, derivarPedidos, type Maestros } from "@/lib/reglas/derivados";
import { canalDeOoll, hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, WmsError, type EndpointWms } from "@/lib/wms/cliente";
import { pedirTodo } from "@/lib/wms/paginar";
import {
  EjecucionSchema,
  FILA_CARGA_SCHEMA_DE_TABLA,
  FILAS_POR_LOTE,
  type DiasActualizacion,
  type Ejecucion,
  type IngestaError,
  type ModuloIngesta,
  type TablaIngesta,
} from "@/schemas/ingesta/ingesta";
import type { WmsFilaCruda } from "@/schemas/wms/raw/pedidos";

/**
 * Ingesta a demanda: lee del WMS las tablas del módulo y las reemplaza de forma
 * atómica en Supabase vía RPCs (staging → confirmar). Ante cualquier error la
 * ejecución queda en 'error' y la tabla vigente no se toca.
 */

/** Lotes simultáneos por carga: más paralelismo satura la base y empuja los lotes al timeout. */
const LOTES_EN_PARALELO = 2;

/**
 * Módulos que se leen de las grillas de pedidos con `ingesta_iniciar(modulo)`.
 * Producción (F6) tiene su propio flujo por rango: src/lib/produccion/ingesta.ts.
 */
export type ModuloPedidos = Exclude<ModuloIngesta, "produccion" | "productividad" | "despacho" | "carga_inicial" | "remanentes" | "ciclo">;

/** Endpoint y filtros de cada tabla. */
const FUENTE_DE_TABLA: Record<
  TablaPedidos,
  { endpoint: EndpointWms; filtros?: Readonly<Record<string, string>>; etiqueta: string }
> = {
  grupo_pedidos: { endpoint: "pedido/find_resumen_grupo_by", etiqueta: "pedidos por grupo" },
  tiendas_destino: { endpoint: "pedido/find_resumen_tienda_by", etiqueta: "pedidos por tienda" },
  grupo_tienda_pedidos: {
    endpoint: "pedido/find_resumen_grupo_tienda_by",
    etiqueta: "pedidos por grupo y tienda",
  },
  pedidos_ecom: { endpoint: "pedido/find_by", filtros: FILTROS_ECOM, etiqueta: "pedidos Ecom" },
};

/**
 * Grillas del WMS que se leen por módulo. No Ecom guarda 3 tablas (TABLAS_DE_MODULO) pero lee
 * solo grupo + tienda: las otras dos se derivan (src/lib/ingesta/desdeGrupoTienda.ts).
 */
const TABLAS_A_LEER: Record<ModuloPedidos, readonly TablaPedidos[]> = {
  noecom: ["grupo_tienda_pedidos"],
  ecom: ["pedidos_ecom"],
};

/** Texto de avance de la lectura, con el rango ("Leyendo pedidos Ecom de la última semana…"). */
function pasoLectura(modulo: ModuloPedidos, dias: DiasActualizacion): string {
  const rango = etiquetaRango(dias);
  return modulo === "noecom"
    ? `Leyendo pedidos ${rango} por grupo y tienda…`
    : `Leyendo pedidos Ecom ${rango}…`;
}

/* ---------------- Errores ---------------- */

/** Error de ingesta listo para responder (status HTTP + cuerpo `IngestaError`). */
export class IngestaFalla extends Error {
  readonly status: number;
  readonly cuerpo: IngestaError;

  constructor(status: number, cuerpo: IngestaError, opciones?: { cause?: unknown }) {
    super(cuerpo.mensaje, opciones);
    this.name = "IngestaFalla";
    this.status = status;
    this.cuerpo = cuerpo;
  }
}

/** Error de una RPC de Supabase (PostgREST). */
class ErrorRpc extends Error {
  readonly detalle: string | null;

  constructor(rpc: string, error: { message: string; details?: string | null; code?: string }) {
    super(`${rpc}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
    this.name = "ErrorRpc";
    this.detalle = error.details ?? null;
  }

  menciona(marca: string): boolean {
    return this.message.includes(marca);
  }
}

const MENSAJE_INTERNO = "Ocurrió un error inesperado al actualizar. Intentá de nuevo.";

function errorInterno(err: unknown, ejecucionId?: string): IngestaFalla {
  console.error("[ingesta] Error interno:", err);
  return new IngestaFalla(
    500,
    { error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO, ...(ejecucionId ? { ejecucionId } : {}) },
    { cause: err },
  );
}

/** Convierte cualquier error en `IngestaFalla` con el status que corresponde. */
function aIngestaFalla(err: unknown, ejecucionId?: string): IngestaFalla {
  if (err instanceof IngestaFalla) return err;
  const conId = ejecucionId ? { ejecucionId } : {};

  if (err instanceof WmsError) {
    console.error(`[ingesta] ${err.codigo}: ${err.message}`);
    switch (err.codigo) {
      case "FALTA_CONFIG_WMS":
        return new IngestaFalla(503, {
          error: "FALTA_CONFIG_WMS",
          mensaje: "Falta configurar el acceso al WMS en el servidor.",
          ...conId,
        });
      case "WMS_LOGIN":
        return new IngestaFalla(502, { error: "WMS_LOGIN", mensaje: err.message, ...conId });
      case "WMS_ERROR":
        return new IngestaFalla(502, { error: "WMS_ERROR", mensaje: err.message, ...conId });
      case "SIN_DATOS":
        return new IngestaFalla(502, { error: "SIN_DATOS", mensaje: err.message, ...conId });
    }
  }

  // Productividad del CD: `ingesta_confirmar` revalida que el tramo no se haya cargado mientras tanto.
  if (err instanceof ErrorRpc && err.menciona("YA_CARGADO")) return yaCargado(err, ejecucionId);

  if (err instanceof ErrorRpc && err.menciona("SIN_DATOS")) {
    return new IngestaFalla(502, {
      error: "SIN_DATOS",
      mensaje: "El WMS no devolvió pedidos: no se reemplazó nada.",
      ...conId,
    });
  }

  return errorInterno(err, ejecucionId);
}

/** YA_CARGADO (Productividad del CD): el detalle de la RPC ya es el texto para el usuario. */
function yaCargado(err: ErrorRpc, ejecucionId?: string): IngestaFalla {
  const detalle = err.detalle?.trim();
  return new IngestaFalla(409, {
    error: "YA_CARGADO",
    mensaje: detalle || "Algunos de estos días ya están cargados y no se vuelven a leer.",
    ...(ejecucionId ? { ejecucionId } : {}),
  });
}

/** Mapea el error de `ingesta_iniciar` (antes de tener ejecución propia). */
function falloAlIniciar(err: ErrorRpc): IngestaFalla {
  if (err.menciona("YA_CARGADO")) return yaCargado(err);
  if (err.menciona("SIN_PERMISO")) {
    return new IngestaFalla(403, {
      error: "SIN_PERMISO",
      mensaje: "No tenés permiso para actualizar este módulo.",
    });
  }
  if (err.menciona("EN_CURSO")) {
    const id = z.uuid().safeParse(err.detalle?.trim());
    return new IngestaFalla(409, {
      error: "EN_CURSO",
      mensaje: "Ya hay una actualización en curso.",
      ...(id.success ? { ejecucionId: id.data } : {}),
    });
  }
  if (err.menciona("MUY_PRONTO")) {
    const crudo = Number.parseFloat(err.detalle ?? "");
    const seg = Number.isFinite(crudo) ? Math.max(0, Math.ceil(crudo)) : null;
    return new IngestaFalla(429, {
      error: "MUY_PRONTO",
      mensaje:
        seg === null
          ? "Esperá unos segundos para volver a actualizar."
          : `Esperá ${seg} segundos para volver a actualizar.`,
      ...(seg === null ? {} : { reintentarEnSeg: seg }),
    });
  }
  return errorInterno(err);
}

/* ---------------- Mapeo DB → Ejecucion ---------------- */

/** Columnas de `ingesta_ejecuciones` que se leen. */
export const COLUMNAS_EJECUCION =
  "id, modulo, estado, paso, iniciada_en, finalizada_en, iniciado_por_email, filas, sellers_desconocidos, error";

const EjecucionRowSchema = z.object({
  id: z.string(),
  modulo: z.string(),
  estado: z.string(),
  paso: z.string().nullable(),
  iniciada_en: z.string(),
  finalizada_en: z.string().nullable(),
  iniciado_por_email: z.string().nullable(),
  filas: z.record(z.string(), z.number()).nullable(),
  sellers_desconocidos: z.array(z.string()).nullable(),
  error: z.string().nullable(),
});

/** Fila cruda de `ingesta_ejecuciones` → `Ejecucion` validada. Lanza ZodError si no cumple. */
export function mapearEjecucion(row: unknown): Ejecucion {
  const r = EjecucionRowSchema.parse(row);
  return EjecucionSchema.parse({
    id: r.id,
    modulo: r.modulo,
    estado: r.estado,
    paso: r.paso,
    iniciadaEn: r.iniciada_en,
    finalizadaEn: r.finalizada_en,
    iniciadoPorEmail: r.iniciado_por_email,
    filas: r.filas ?? {},
    sellersDesconocidos: r.sellers_desconocidos ?? [],
    error: r.error,
  });
}

/* ---------------- RPCs ---------------- */

async function rpc(
  supabase: SupabaseClient,
  nombre: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw new ErrorRpc(nombre, error);
  return data as unknown;
}

/** Avance visible en la UI (best effort: no aborta la lectura). */
export async function progreso(supabase: SupabaseClient, id: string, paso: string): Promise<void> {
  try {
    await rpc(supabase, "ingesta_progreso", { p_id: id, p_paso: paso });
  } catch (err) {
    console.error("[ingesta] No se pudo registrar el progreso:", err);
  }
}

function enLotes<T>(lista: readonly T[], tamano: number): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano));
  return salida;
}

/**
 * Carga una tabla en staging de a FILAS_POR_LOTE: hasta LOTES_EN_PARALELO lotes a la vez.
 * `rpcLote`: la RPC de carga (Pendiente de Despacho usa la suya, `despacho_cargar_lote`).
 */
export async function cargarTabla(
  supabase: SupabaseClient,
  id: string,
  tabla: TablaIngesta,
  filas: readonly object[],
  rpcLote = "ingesta_cargar_lote",
): Promise<void> {
  const lotes = enLotes(filas, FILAS_POR_LOTE);
  let siguiente = 0;
  // Al primer lote fallido los demás trabajadores dejan de tomar lotes: así `ingesta_fallar`
  // no compite con inserts que ya no sirven.
  let fallo = false;
  const trabajador = async () => {
    while (!fallo && siguiente < lotes.length) {
      const lote = lotes[siguiente++];
      try {
        await rpc(supabase, rpcLote, { p_id: id, p_tabla: tabla, p_filas: lote });
      } catch (err) {
        fallo = true;
        throw err;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(LOTES_EN_PARALELO, lotes.length) }, trabajador),
  );
}

/* ---------------- Derivados (F3) ---------------- */

const PASO_DERIVADOS = "Calculando canal, cliente y grupo…";

/** Tabla lista para cargar: filas crudas + derivados, ya validadas. */
type TablaACargar = { tabla: TablaPedidos; filas: object[] };

/** Valida una fila de carga contra el contrato; si no cumple → ERROR_INTERNO con el motivo. */
function validarCarga(
  tabla: TablaPedidos,
  fila: { pedido: string } & Record<string, unknown>,
  ejecucionId: string,
): object {
  const parsed = FILA_CARGA_SCHEMA_DE_TABLA[tabla].safeParse(fila);
  if (!parsed.success) {
    console.error(`[ingesta] Fila de carga inválida (${tabla}):`, z.prettifyError(parsed.error));
    throw new IngestaFalla(500, {
      error: "ERROR_INTERNO",
      mensaje: `No se pudo calcular canal, cliente y grupo del pedido ${fila.pedido} (${tabla}): no se guardó nada.`,
      ejecucionId,
    });
  }
  return parsed.data;
}

/** Maestros para los derivados de No Ecom; si fallan, la ingesta falla (no se guardan vacíos). */
async function maestrosParaIngesta(supabase: SupabaseClient, ejecucionId: string): Promise<Maestros> {
  try {
    return await cargarMaestros(supabase);
  } catch (err) {
    console.error("[ingesta] No se pudieron leer los maestros:", err);
    throw new IngestaFalla(
      500,
      {
        error: "ERROR_INTERNO",
        mensaje:
          "No se pudieron leer los maestros de clientes y grupos para calcular canal, cliente y grupo: no se guardó nada. Intentá de nuevo.",
        ejecucionId,
      },
      { cause: err },
    );
  }
}

/** Mapea las filas crudas y les agrega los derivados del módulo. */
async function prepararCarga(
  modulo: ModuloPedidos,
  supabase: SupabaseClient,
  ejecucionId: string,
  crudasDe: (tabla: TablaPedidos) => readonly WmsFilaCruda[],
): Promise<TablaACargar[]> {
  if (modulo === "ecom") {
    // Mapeo + validación contra el contrato (una fila inválida aborta).
    const pedidos = crudasDe("pedidos_ecom").map(aFilaPedidoEcom);
    await progreso(supabase, ejecucionId, PASO_DERIVADOS);
    return [
      {
        tabla: "pedidos_ecom",
        filas: pedidos.map((f) =>
          validarCarga("pedidos_ecom", { ...f, canal_ooll: canalDeOoll(f.ooll_asignado) }, ejecucionId),
        ),
      },
    ];
  }

  // Una sola lectura: "por grupo" y "por tienda" se arman agregando grupo + tienda
  // (validado contra los tres reportes; ver src/lib/ingesta/desdeGrupoTienda.ts).
  const grupoTienda = crudasDe("grupo_tienda_pedidos").map(aFilaGrupoTienda);
  const grupos = grupoPedidosDesdeGrupoTienda(grupoTienda);
  const tiendas = tiendasDestinoDesdeGrupoTienda(grupoTienda);

  await progreso(supabase, ejecucionId, PASO_DERIVADOS);
  const m = await maestrosParaIngesta(supabase, ejecucionId);

  const porPedido = derivarPedidos(grupos, tiendas, m);
  const derivadosGt = derivarGrupoTienda(grupoTienda, m);

  return [
    {
      tabla: "grupo_pedidos",
      filas: grupos.map((f) => validarCarga("grupo_pedidos", { ...f, ...porPedido.get(f.pedido) }, ejecucionId)),
    },
    { tabla: "tiendas_destino", filas: tiendas.map((f) => validarCarga("tiendas_destino", f, ejecucionId)) },
    {
      tabla: "grupo_tienda_pedidos",
      filas: grupoTienda.map((f, i) =>
        validarCarga("grupo_tienda_pedidos", { ...f, ...derivadosGt[i] }, ejecucionId),
      ),
    },
  ];
}

/* ---------------- Ciclo de vida de una ejecución (compartido con Producción) ---------------- */

/** Lee la fila final de `ingesta_ejecuciones` y la mapea a `Ejecucion`. */
async function leerEjecucion(supabase: SupabaseClient, id: string): Promise<Ejecucion> {
  const { data, error } = await supabase
    .from("ingesta_ejecuciones")
    .select(COLUMNAS_EJECUCION)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ErrorRpc("leer ingesta_ejecuciones", error);
  if (!data) throw new Error(`No se encontró la ejecución ${id} después de confirmar.`);
  return mapearEjecucion(data);
}

/**
 * Corre una ejecución completa:
 *  1. RPC `iniciar.rpc(iniciar.args)` → id (errores SIN_PERMISO / EN_CURSO / MUY_PRONTO mapeados).
 *  2. `trabajo(id)`: lectura del WMS + carga en staging; devuelve las filas esperadas por tabla.
 *  3. RPC `ingesta_confirmar(id, esperadas)` y lectura de la `Ejecucion` final.
 * Ante cualquier error antes de confirmar: RPC `ingesta_fallar` y lanza `IngestaFalla`.
 */
export async function correrEjecucion(
  supabase: SupabaseClient,
  iniciar: { rpc: string; args: Record<string, unknown> },
  /** Devuelve las filas esperadas por tabla (`{ [tabla]: n }`) para `ingesta_confirmar`. */
  trabajo: (id: string) => Promise<Record<string, number>>,
  /** RPC de confirmación (Pendiente de Despacho usa `despacho_confirmar`). */
  rpcConfirmar = "ingesta_confirmar",
): Promise<Ejecucion> {
  // 1. Iniciar (bloqueo por módulo y, si corresponde, mínimo entre lecturas).
  let id: string;
  try {
    const crudo = await rpc(supabase, iniciar.rpc, iniciar.args);
    id = z.uuid().parse(crudo);
  } catch (err) {
    throw err instanceof ErrorRpc ? falloAlIniciar(err) : errorInterno(err);
  }

  let confirmado = false;
  try {
    // 2. Lectura + staging.
    const esperadas = await trabajo(id);

    // 3. Confirmar: swap atómico staging → tabla vigente.
    await rpc(supabase, rpcConfirmar, { p_id: id, p_esperadas: esperadas });
    confirmado = true;

    // 4. Ejecución final.
    return await leerEjecucion(supabase, id);
  } catch (err) {
    const falla = aIngestaFalla(err, id);
    // Ya confirmada: los datos quedaron OK; no se marca como fallida.
    if (!confirmado) {
      try {
        await rpc(supabase, "ingesta_fallar", { p_id: id, p_error: falla.cuerpo.mensaje });
      } catch (errFallar) {
        console.error("[ingesta] No se pudo marcar la ejecución como fallida:", errFallar);
      }
    }
    throw falla;
  }
}

/* ---------------- Flujo principal (No Ecom / Ecom) ---------------- */

/**
 * Ejecuta la ingesta de `modulo` con el cliente Supabase del usuario (las RPCs validan
 * permiso). `dias` = 30 → lectura de DIAS_INGESTA días y reemplazo total; 7 / 14 → lectura
 * desde hoy AR − (dias − 1) y `ingesta_confirmar` reemplaza solo desde ese día.
 * Devuelve la `Ejecucion` final o lanza `IngestaFalla`.
 */
export async function ejecutarIngesta(
  modulo: ModuloPedidos,
  supabase: SupabaseClient,
  dias: DiasActualizacion = 30,
): Promise<Ejecucion> {
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_dias", args: { p_modulo: modulo, p_dias: dias } },
    (id) => leerYCargarPedidos(modulo, supabase, id, dias),
  );
}

/** Pasos 2–5 de No Ecom / Ecom: login, lectura, derivados y staging. Devuelve las esperadas. */
async function leerYCargarPedidos(
  modulo: ModuloPedidos,
  supabase: SupabaseClient,
  id: string,
  dias: DiasActualizacion,
): Promise<Record<string, number>> {
  // 2. Login al WMS.
  await progreso(supabase, id, "Entrando al WMS…");
  const sesionWms = await abrirSesionWms();

  // 3. Lectura de todas las tablas del módulo en paralelo (desde = `rango_desde` de la RPC).
  await progreso(supabase, id, pasoLectura(modulo, dias));
  const desde = desdeParaDias(dias, hoyArgentina());
  const tablas: readonly TablaPedidos[] = TABLAS_A_LEER[modulo];
  const crudas = await Promise.all(
    tablas.map(async (tabla) => {
      const fuente = FUENTE_DE_TABLA[tabla];
      const filas = await pedirTodo(sesionWms, fuente.endpoint, desde, { ...fuente.filtros });
      if (filas.length === 0) {
        throw new WmsError(
          "SIN_DATOS",
          `El WMS no devolvió ${fuente.etiqueta} desde ${desde}: no se reemplazó nada.`,
        );
      }
      return { tabla, filas };
    }),
  );

  // 4. Mapeo + validación contra el contrato (una fila inválida aborta) y derivados F3
  //    (canal/cliente/grupo con los maestros; canal MELI/INTRALOG en Ecom).
  const crudasPorTabla = new Map<TablaPedidos, readonly WmsFilaCruda[]>(
    crudas.map((c) => [c.tabla, c.filas]),
  );
  const mapeadas = await prepararCarga(
    modulo,
    supabase,
    id,
    (tabla) => crudasPorTabla.get(tabla) ?? [],
  );

  // 5. Carga en staging.
  const total = mapeadas.reduce((s, t) => s + t.filas.length, 0);
  await progreso(supabase, id, `Guardando ${fmtEntero.format(total)} filas…`);
  // Una tabla por vez: en paralelo eran hasta 3 × LOTES_EN_PARALELO inserts simultáneos y la
  // base cortaba lotes por statement_timeout.
  for (const t of mapeadas) await cargarTabla(supabase, id, t.tabla, t.filas);

  // Filas esperadas por tabla (las valida `ingesta_confirmar`).
  return Object.fromEntries(mapeadas.map((t) => [t.tabla, t.filas.length]));
}
