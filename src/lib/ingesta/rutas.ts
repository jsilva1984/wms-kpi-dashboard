// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderError as responderErrorDatos } from "@/lib/datos/http";
import { separarVencida } from "@/lib/ingesta/vencida";
import {
  COLUMNAS_EJECUCION,
  ejecutarIngesta,
  IngestaFalla,
  mapearEjecucion,
  type ModuloPedidos,
} from "@/lib/ingesta/ejecutar";
import type { Permiso, Sesion } from "@/schemas/auth/permisos";
import {
  ActualizarIngestaBodySchema,
  EjecucionSchema,
  EstadoIngestaResponseSchema,
  IngestaErrorSchema,
  type DiasActualizacion,
  type Ejecucion,
  type EstadoEjecucion,
  type IngestaError,
  type ModuloIngesta,
} from "@/schemas/ingesta/ingesta";

/**
 * Fábricas de Route Handlers de ingesta:
 *  - POST /api/ingesta/{modulo}        → `Ejecucion` (200) o `IngestaError`.
 *  - GET  /api/ingesta/{modulo}/estado → `EstadoIngestaResponse` o `IngestaError`.
 * Todas las respuestas sin caché.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

function permisoActualizar(modulo: ModuloIngesta): Permiso {
  return `${modulo}.actualizar` as const;
}

/** Responde un `IngestaError` validado. */
export function responderIngestaError(cuerpo: IngestaError, status: number): Response {
  return responderError(cuerpo, status);
}

function responderError(cuerpo: IngestaError, status: number): Response {
  const parsed = IngestaErrorSchema.safeParse(cuerpo);
  if (!parsed.success) {
    console.error("[ingesta] Error fuera de contrato:", z.prettifyError(parsed.error));
    return NextResponse.json<IngestaError>(
      { error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO },
      { status: 500, headers: SIN_CACHE },
    );
  }
  return NextResponse.json(parsed.data, { status, headers: SIN_CACHE });
}

/** Valida `datos` con `schema` y responde 200; fuera de contrato → 500 `IngestaError`. */
export function responderValidado<S extends z.ZodType>(schema: S, datos: unknown): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error("[ingesta] Respuesta fuera de contrato:", z.prettifyError(parsed.error));
    return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
  }
  return NextResponse.json(parsed.data, { status: 200, headers: SIN_CACHE });
}

/* ---------------- POST: actualizar ---------------- */

/**
 * Corre una ingesta y responde la `Ejecucion` validada (200) o el `IngestaError`
 * de la `IngestaFalla` (cualquier otro error → 500 ERROR_INTERNO).
 */
export async function responderEjecucion(
  modulo: ModuloIngesta,
  correr: () => Promise<Ejecucion>,
): Promise<Response> {
  try {
    const ejecucion = await correr();
    return responderValidado(EjecucionSchema, ejecucion);
  } catch (err) {
    if (err instanceof IngestaFalla) return responderError(err.cuerpo, err.status);
    console.error(`[ingesta] POST ${modulo}:`, err);
    return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
  }
}

type DiasLeidos = { ok: true; dias: DiasActualizacion } | { ok: false; respuesta: Response };

/**
 * Body de POST /api/ingesta/{noecom|ecom}: vacío → 30 días; con contenido →
 * `ActualizarIngestaBody` validado. Inválido → 400 `{ error: "DATOS_INVALIDOS", mensaje }`.
 */
async function leerDias(req: Request): Promise<DiasLeidos> {
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return { ok: false, respuesta: responderDatosInvalidos("No se pudo leer el cuerpo.") };
  }
  if (texto.trim() === "") return { ok: true, dias: 30 };

  let json: unknown;
  try {
    json = JSON.parse(texto) as unknown;
  } catch {
    return { ok: false, respuesta: responderDatosInvalidos("El cuerpo no es JSON válido.") };
  }
  const parsed = ActualizarIngestaBodySchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, respuesta: responderDatosInvalidos(z.prettifyError(parsed.error)) };
  }
  return { ok: true, dias: parsed.data.dias };
}

function responderDatosInvalidos(mensaje: string): Response {
  return responderErrorDatos("DATOS_INVALIDOS", mensaje, 400);
}

/**
 * POST que ejecuta la ingesta de `modulo` (requiere `{modulo}.actualizar`).
 * Body opcional `{ dias: 7 | 14 | 30 }`; sin body = 30 días.
 */
export function crearPostActualizar(modulo: ModuloPedidos) {
  return conPermiso(permisoActualizar(modulo), async (req, { supabase }) => {
    await connection();
    const leido = await leerDias(req);
    if (!leido.ok) return leido.respuesta;
    const { dias } = leido;
    return responderEjecucion(modulo, () => ejecutarIngesta(modulo, supabase, dias));
  });
}

/* ---------------- GET: estado ---------------- */

/** Última ejecución del módulo con `estado` (RLS ya filtra lo visible). */
async function ultimaEjecucion(
  supabase: SupabaseClient,
  modulo: ModuloIngesta,
  estado: EstadoEjecucion,
): Promise<Ejecucion | null> {
  const { data, error } = await supabase
    .from("ingesta_ejecuciones")
    .select(COLUMNAS_EJECUCION)
    .eq("modulo", modulo)
    .eq("estado", estado)
    .order("iniciada_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Error leyendo ingesta_ejecuciones (${estado}): ${error.message}`);
  return data ? mapearEjecucion(data) : null;
}

export type EjecucionesDelModulo = {
  ultimaOk: Ejecucion | null;
  enCurso: Ejecucion | null;
  ultimoError: Ejecucion | null;
};

/**
 * Última OK, en curso (una vencida pasa a error) y último error posterior a la última OK.
 * Lanza si falla la lectura.
 */
export async function leerEjecucionesDelModulo(
  supabase: SupabaseClient,
  modulo: ModuloIngesta,
): Promise<EjecucionesDelModulo> {
  const [ultimaOk, enCursoCrudo, ultimoErrorDb] = await Promise.all([
    ultimaEjecucion(supabase, modulo, "ok"),
    ultimaEjecucion(supabase, modulo, "en_curso"),
    ultimaEjecucion(supabase, modulo, "error"),
  ]);

  // Una 'en_curso' vencida (la función cortó y no llegó a marcarla) se muestra como error.
  const { enCurso, vencida } = separarVencida(enCursoCrudo, Date.now());
  const ultimoErrorCualquiera = vencida ?? ultimoErrorDb;

  // Solo cuenta el error si es posterior a la última OK (o si nunca hubo OK).
  const ultimoError =
    ultimoErrorCualquiera &&
    (ultimaOk === null ||
      Date.parse(ultimoErrorCualquiera.iniciadaEn) > Date.parse(ultimaOk.iniciadaEn))
      ? ultimoErrorCualquiera
      : null;

  return { ultimaOk, enCurso, ultimoError };
}

/** ¿Tiene algún permiso `{modulo}.*` (o es admin)? */
export function tieneAlgunPermiso(sesion: Sesion, modulo: ModuloIngesta): boolean {
  return sesion.esAdmin || sesion.permisos.some((p) => p.permiso.startsWith(`${modulo}.`));
}

/** GET con el estado de la ingesta de `modulo` (requiere algún permiso del módulo). */
export function crearGetEstado(modulo: ModuloIngesta) {
  return conSesion(async (_req, { sesion, supabase }) => {
    await connection();

    if (!tieneAlgunPermiso(sesion, modulo)) {
      return responderError(
        { error: "SIN_PERMISO", mensaje: "No tenés permiso para ver este módulo." },
        403,
      );
    }

    try {
      const ejecuciones = await leerEjecucionesDelModulo(supabase, modulo);
      return responderValidado(EstadoIngestaResponseSchema, {
        modulo,
        ...ejecuciones,
        puedeActualizar: puede(sesion, permisoActualizar(modulo)),
      });
    } catch (err) {
      console.error(`[ingesta] GET estado ${modulo}:`, err);
      return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
    }
  });
}
