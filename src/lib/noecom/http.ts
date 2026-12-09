// Solo servidor.

import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { conPermiso, type RouteCtx } from "@/lib/auth/sesion";
import type { Permiso } from "@/schemas/auth/permisos";
import { FiltrosResumenSchema, type FiltrosResumen } from "@/schemas/noecom/noecom";

/**
 * Helpers HTTP compartidos por /api/noecom/*.
 * Errores propios: `{ error, mensaje }` (401/403 los resuelve `conPermiso` con `AuthError`).
 * Todas las respuestas llevan `Cache-Control: no-store`.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

export type NoecomError = {
  error: "DATOS_INVALIDOS" | "NO_ENCONTRADO" | "ERROR_INTERNO";
  mensaje: string;
};

export function responderError(
  error: NoecomError["error"],
  mensaje: string,
  status: 400 | 404 | 500,
): Response {
  return NextResponse.json<NoecomError>({ error, mensaje }, { status, headers: SIN_CACHE });
}

/** Valida `datos` con el schema del contrato; fuera de contrato → 500 ERROR_INTERNO. */
export function responderValidado<S extends z.ZodType>(
  contexto: string,
  schema: S,
  datos: z.input<S>,
): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error(`[noecom] ${contexto}: respuesta fuera de contrato:`, z.prettifyError(parsed.error));
    return responderError(
      "ERROR_INTERNO",
      "Los datos leídos no cumplen el contrato esperado.",
      500,
    );
  }
  return NextResponse.json(parsed.data, { status: 200, headers: SIN_CACHE });
}

/**
 * Route Handler de No Ecom: exige `permiso` (con `?marca=` ya aplicado en `ctx.marcaIds`),
 * marca la ruta como dinámica y convierte cualquier excepción en 500 ERROR_INTERNO.
 */
export function rutaNoecom(
  permiso: Permiso,
  contexto: string,
  handler: (req: NextRequest, ctx: RouteCtx) => Promise<Response>,
): (req: NextRequest) => Promise<Response> {
  return conPermiso(permiso, async (req, ctx) => {
    await connection();
    try {
      return await handler(req, ctx);
    } catch (err) {
      console.error(`[noecom] ${contexto}:`, err);
      return responderError("ERROR_INTERNO", MENSAJE_INTERNO, 500);
    }
  });
}

/* ---------------- Filtros del Resumen ---------------- */

export type FiltrosLeidos = { ok: true; filtros: FiltrosResumen } | { ok: false; respuesta: Response };

/**
 * Query `desde`, `hasta`, `tipoPedido`, `canal` (repetible), `incluirTerminados=1`
 * → `FiltrosResumen`. Parámetros vacíos se ignoran; inválidos → 400 DATOS_INVALIDOS.
 */
export function leerFiltrosResumen(sp: URLSearchParams): FiltrosLeidos {
  const parsed = FiltrosResumenSchema.safeParse({
    desde: sp.get("desde") || undefined,
    hasta: sp.get("hasta") || undefined,
    tipoPedido: sp.get("tipoPedido") || undefined,
    canales: sp.getAll("canal").filter((c) => c !== ""),
    incluirTerminados: sp.get("incluirTerminados") === "1",
  });
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: responderError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400),
    };
  }
  const f = parsed.data;
  if (f.desde && f.hasta && f.desde > f.hasta) {
    return {
      ok: false,
      respuesta: responderError("DATOS_INVALIDOS", "`desde` no puede ser posterior a `hasta`.", 400),
    };
  }
  return { ok: true, filtros: f };
}

/** Argumentos SQL comunes de `noecom_resumen` / `noecom_resumen_canal`. */
export function argsFiltros(f: FiltrosResumen): Record<string, unknown> {
  return {
    p_desde: f.desde ?? null,
    p_hasta: f.hasta ?? null,
    p_tipo: f.tipoPedido ?? null,
    p_canales: f.canales,
    p_incluir_terminados: f.incluirTerminados,
  };
}
