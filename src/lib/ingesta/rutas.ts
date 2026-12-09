// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import {
  COLUMNAS_EJECUCION,
  ejecutarIngesta,
  IngestaFalla,
  mapearEjecucion,
} from "@/lib/ingesta/ejecutar";
import type { Permiso } from "@/schemas/auth/permisos";
import {
  EjecucionSchema,
  EstadoIngestaResponseSchema,
  IngestaErrorSchema,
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

/** Valida `datos` con `schema` y responde 200; fuera de contrato → 500. */
function responderValidado<S extends z.ZodType>(schema: S, datos: unknown): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error("[ingesta] Respuesta fuera de contrato:", z.prettifyError(parsed.error));
    return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
  }
  return NextResponse.json(parsed.data, { status: 200, headers: SIN_CACHE });
}

/* ---------------- POST: actualizar ---------------- */

/** POST que ejecuta la ingesta completa de `modulo` (requiere `{modulo}.actualizar`). */
export function crearPostActualizar(modulo: ModuloIngesta) {
  return conPermiso(permisoActualizar(modulo), async (_req, { supabase }) => {
    await connection();
    try {
      const ejecucion = await ejecutarIngesta(modulo, supabase);
      return responderValidado(EjecucionSchema, ejecucion);
    } catch (err) {
      if (err instanceof IngestaFalla) return responderError(err.cuerpo, err.status);
      console.error(`[ingesta] POST ${modulo}:`, err);
      return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
    }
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

/** GET con el estado de la ingesta de `modulo` (requiere algún permiso del módulo). */
export function crearGetEstado(modulo: ModuloIngesta) {
  return conSesion(async (_req, { sesion, supabase }) => {
    await connection();

    const tieneAlguno =
      sesion.esAdmin || sesion.permisos.some((p) => p.permiso.startsWith(`${modulo}.`));
    if (!tieneAlguno) {
      return responderError(
        { error: "SIN_PERMISO", mensaje: "No tenés permiso para ver este módulo." },
        403,
      );
    }

    try {
      const [ultimaOk, enCurso, ultimoErrorCualquiera] = await Promise.all([
        ultimaEjecucion(supabase, modulo, "ok"),
        ultimaEjecucion(supabase, modulo, "en_curso"),
        ultimaEjecucion(supabase, modulo, "error"),
      ]);

      // Solo cuenta el error si es posterior a la última OK (o si nunca hubo OK).
      const ultimoError =
        ultimoErrorCualquiera &&
        (ultimaOk === null ||
          Date.parse(ultimoErrorCualquiera.iniciadaEn) > Date.parse(ultimaOk.iniciadaEn))
          ? ultimoErrorCualquiera
          : null;

      return responderValidado(EstadoIngestaResponseSchema, {
        modulo,
        ultimaOk,
        enCurso,
        ultimoError,
        puedeActualizar: puede(sesion, permisoActualizar(modulo)),
      });
    } catch (err) {
      console.error(`[ingesta] GET estado ${modulo}:`, err);
      return responderError({ error: "ERROR_INTERNO", mensaje: MENSAJE_INTERNO }, 500);
    }
  });
}
