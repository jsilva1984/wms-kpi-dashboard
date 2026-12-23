// Solo servidor.

import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { conPermiso, type RouteCtx } from "@/lib/auth/sesion";
import type { Permiso } from "@/schemas/auth/permisos";

/**
 * Helpers HTTP compartidos por las rutas de datos (/api/noecom/*, /api/ecom/*).
 * Errores propios: `{ error, mensaje }` (401/403 los resuelve `conPermiso` con `AuthError`).
 * Todas las respuestas llevan `Cache-Control: no-store`.
 * `modulo` solo se usa como prefijo de los logs (`[noecom]`, `[ecom]`).
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

/** Tamaño de cada parte de una respuesta grande. */
const PARTE_BYTES = 256 * 1024;

const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

export type ErrorDatos = {
  error: "DATOS_INVALIDOS" | "NO_ENCONTRADO" | "ERROR_INTERNO";
  mensaje: string;
};

export function responderError(
  error: ErrorDatos["error"],
  mensaje: string,
  status: 400 | 404 | 500,
): Response {
  return NextResponse.json<ErrorDatos>({ error, mensaje }, { status, headers: SIN_CACHE });
}

/** Valida `datos` con el schema del contrato; fuera de contrato → 500 ERROR_INTERNO. */
export function responderValidadoEn<S extends z.ZodType>(
  modulo: string,
  contexto: string,
  schema: S,
  datos: z.input<S>,
): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error(`[${modulo}] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(parsed.error));
    return responderError(
      "ERROR_INTERNO",
      "Los datos leídos no cumplen el contrato esperado.",
      500,
    );
  }
  return NextResponse.json(parsed.data, { status: 200, headers: SIN_CACHE });
}

/** Igual que `responderValidadoEn`, por partes: Vercel corta en 4,5 MB las respuestas que no van en streaming. */
export function responderGrandeEn<S extends z.ZodType>(modulo: string, contexto: string, schema: S, datos: z.input<S>): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error(`[${modulo}] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(parsed.error));
    return responderError("ERROR_INTERNO", "Los datos leídos no cumplen el contrato esperado.", 500);
  }
  const bytes = new TextEncoder().encode(JSON.stringify(parsed.data));
  let pos = 0;
  const cuerpo = new ReadableStream<Uint8Array>({
    pull(c) {
      if (pos >= bytes.length) return c.close();
      c.enqueue(bytes.subarray(pos, pos + PARTE_BYTES));
      pos += PARTE_BYTES;
    },
  });
  return new Response(cuerpo, { status: 200, headers: { ...SIN_CACHE, "Content-Type": "application/json; charset=utf-8" } });
}

/**
 * Route Handler de datos: exige `permiso` (con `?marca=` ya aplicado en `ctx.marcaIds`),
 * marca la ruta como dinámica y convierte cualquier excepción en 500 ERROR_INTERNO.
 */
export function rutaDatos(
  modulo: string,
  permiso: Permiso,
  contexto: string,
  handler: (req: NextRequest, ctx: RouteCtx) => Promise<Response>,
): (req: NextRequest) => Promise<Response> {
  return conPermiso(permiso, async (req, ctx) => {
    await connection();
    try {
      return await handler(req, ctx);
    } catch (err) {
      console.error(`[${modulo}] ${contexto}:`, err);
      return responderError("ERROR_INTERNO", MENSAJE_INTERNO, 500);
    }
  });
}

/** `desde > hasta` (ambas ISO) → 400 DATOS_INVALIDOS; si no, null. */
export function validarRangoFechas(desde?: string, hasta?: string): Response | null {
  if (desde && hasta && desde > hasta) {
    return responderError("DATOS_INVALIDOS", "`desde` no puede ser posterior a `hasta`.", 400);
  }
  return null;
}
