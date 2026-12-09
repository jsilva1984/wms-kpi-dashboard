// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { fmtEntero } from "@/lib/format";
import {
  FILTROS_ECOM,
  aFilaGrupoPedido,
  aFilaGrupoTienda,
  aFilaPedidoEcom,
  aFilaTiendaDestino,
} from "@/lib/ingesta/mappers";
import { cargarMaestros } from "@/lib/maestros/cargar";
import { derivarGrupoTienda, derivarPedidos, type Maestros } from "@/lib/reglas/derivados";
import { canalDeOoll } from "@/lib/reglas/ecom";
import { abrirSesionWms, WmsError, type EndpointWms } from "@/lib/wms/cliente";
import { fechaHaceDias, pedirTodo } from "@/lib/wms/paginar";
import {
  DIAS_INGESTA,
  EjecucionSchema,
  FILA_CARGA_SCHEMA_DE_TABLA,
  FILAS_POR_LOTE,
  TABLAS_DE_MODULO,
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

const LOTES_EN_PARALELO = 3;

/** Endpoint y filtros de cada tabla. */
const FUENTE_DE_TABLA: Record<
  TablaIngesta,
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

const PASO_LECTURA: Record<ModuloIngesta, string> = {
  noecom: "Leyendo pedidos por grupo, por tienda y por grupo y tienda…",
  ecom: "Leyendo pedidos Ecom…",
};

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

  if (err instanceof ErrorRpc && err.menciona("SIN_DATOS")) {
    return new IngestaFalla(502, {
      error: "SIN_DATOS",
      mensaje: "El WMS no devolvió pedidos: no se reemplazó nada.",
      ...conId,
    });
  }

  return errorInterno(err, ejecucionId);
}

/** Mapea el error de `ingesta_iniciar` (antes de tener ejecución propia). */
function falloAlIniciar(err: ErrorRpc): IngestaFalla {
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
async function progreso(supabase: SupabaseClient, id: string, paso: string): Promise<void> {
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

/** Carga una tabla en staging: hasta LOTES_EN_PARALELO lotes a la vez. */
async function cargarTabla(
  supabase: SupabaseClient,
  id: string,
  tabla: TablaIngesta,
  filas: readonly object[],
): Promise<void> {
  const lotes = enLotes(filas, FILAS_POR_LOTE);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < lotes.length) {
      const lote = lotes[siguiente++];
      await rpc(supabase, "ingesta_cargar_lote", { p_id: id, p_tabla: tabla, p_filas: lote });
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(LOTES_EN_PARALELO, lotes.length) }, trabajador),
  );
}

/* ---------------- Derivados (F3) ---------------- */

const PASO_DERIVADOS = "Calculando canal, cliente y grupo…";

/** Tabla lista para cargar: filas crudas + derivados, ya validadas. */
type TablaACargar = { tabla: TablaIngesta; filas: object[] };

/** Valida una fila de carga contra el contrato; si no cumple → ERROR_INTERNO con el motivo. */
function validarCarga(
  tabla: TablaIngesta,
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
  modulo: ModuloIngesta,
  supabase: SupabaseClient,
  ejecucionId: string,
  crudasDe: (tabla: TablaIngesta) => readonly WmsFilaCruda[],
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

  const grupos = crudasDe("grupo_pedidos").map(aFilaGrupoPedido);
  const tiendas = crudasDe("tiendas_destino").map(aFilaTiendaDestino);
  const grupoTienda = crudasDe("grupo_tienda_pedidos").map(aFilaGrupoTienda);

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

/* ---------------- Flujo principal ---------------- */

/**
 * Ejecuta la ingesta completa de `modulo` con el cliente Supabase del usuario
 * (las RPCs validan permiso). Devuelve la `Ejecucion` final o lanza `IngestaFalla`.
 */
export async function ejecutarIngesta(
  modulo: ModuloIngesta,
  supabase: SupabaseClient,
): Promise<Ejecucion> {
  // 1. Iniciar (bloqueo por módulo y mínimo entre lecturas).
  let id: string;
  try {
    const crudo = await rpc(supabase, "ingesta_iniciar", { p_modulo: modulo });
    id = z.uuid().parse(crudo);
  } catch (err) {
    throw err instanceof ErrorRpc ? falloAlIniciar(err) : errorInterno(err);
  }

  let confirmado = false;
  try {
    // 2. Login al WMS.
    await progreso(supabase, id, "Entrando al WMS…");
    const sesionWms = await abrirSesionWms();

    // 3. Lectura de todas las tablas del módulo en paralelo.
    await progreso(supabase, id, PASO_LECTURA[modulo]);
    const desde = fechaHaceDias(DIAS_INGESTA);
    const tablas: readonly TablaIngesta[] = TABLAS_DE_MODULO[modulo];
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
    const crudasPorTabla = new Map<TablaIngesta, readonly WmsFilaCruda[]>(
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
    await Promise.all(mapeadas.map((t) => cargarTabla(supabase, id, t.tabla, t.filas)));

    // 6. Confirmar: swap atómico staging → tabla vigente.
    const esperadas = Object.fromEntries(mapeadas.map((t) => [t.tabla, t.filas.length]));
    await rpc(supabase, "ingesta_confirmar", { p_id: id, p_esperadas: esperadas });
    confirmado = true;

    // 7. Ejecución final.
    const { data, error } = await supabase
      .from("ingesta_ejecuciones")
      .select(COLUMNAS_EJECUCION)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new ErrorRpc("leer ingesta_ejecuciones", error);
    if (!data) throw new Error(`No se encontró la ejecución ${id} después de confirmar.`);
    return mapearEjecucion(data);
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
