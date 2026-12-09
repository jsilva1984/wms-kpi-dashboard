// Solo servidor.

import type { NextRequest } from "next/server";
import { z } from "zod";

import type { RouteCtx } from "@/lib/auth/sesion";
import {
  responderError,
  responderValidadoEn,
  rutaDatos,
  validarRangoFechas,
} from "@/lib/datos/http";
import type { Permiso } from "@/schemas/auth/permisos";
import { FiltrosResumenEcomSchema, type FiltrosResumenEcom } from "@/schemas/ecom/ecom";

/**
 * Helpers HTTP de /api/ecom/*. Mismo formato de error que No Ecom (`{ error, mensaje }`),
 * logs con prefijo `[ecom]`, `Cache-Control: no-store`.
 */

export { responderError };

/** Valida `datos` con el schema del contrato; fuera de contrato → 500 ERROR_INTERNO. */
export function responderValidado<S extends z.ZodType>(
  contexto: string,
  schema: S,
  datos: z.input<S>,
): Response {
  return responderValidadoEn("ecom", contexto, schema, datos);
}

/**
 * Route Handler de Ecom: exige `permiso` (con `?marca=` ya aplicado en `ctx.marcaIds`),
 * marca la ruta como dinámica y convierte cualquier excepción en 500 ERROR_INTERNO.
 */
export function rutaEcom(
  permiso: Permiso,
  contexto: string,
  handler: (req: NextRequest, ctx: RouteCtx) => Promise<Response>,
): (req: NextRequest) => Promise<Response> {
  return rutaDatos("ecom", permiso, contexto, handler);
}

/* ---------------- Filtros del Resumen ---------------- */

export type FiltrosEcomLeidos =
  | { ok: true; filtros: FiltrosResumenEcom }
  | { ok: false; respuesta: Response };

/**
 * Query `desde`, `hasta`, `incluirTodos=1` → `FiltrosResumenEcom`.
 * Parámetros vacíos se ignoran; inválidos o `desde > hasta` → 400 DATOS_INVALIDOS.
 */
export function leerFiltrosResumenEcom(sp: URLSearchParams): FiltrosEcomLeidos {
  const parsed = FiltrosResumenEcomSchema.safeParse({
    desde: sp.get("desde") || undefined,
    hasta: sp.get("hasta") || undefined,
    incluirTodos: sp.get("incluirTodos") === "1",
  });
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: responderError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400),
    };
  }
  const f = parsed.data;
  const rangoInvalido = validarRangoFechas(f.desde, f.hasta);
  if (rangoInvalido) return { ok: false, respuesta: rangoInvalido };
  return { ok: true, filtros: f };
}

/** Argumentos SQL comunes de `ecom_resumen` / `ecom_resumen_canal`. */
export function argsFiltrosEcom(f: FiltrosResumenEcom): Record<string, unknown> {
  return {
    p_desde: f.desde ?? null,
    p_hasta: f.hasta ?? null,
    p_incluir_todos: f.incluirTodos,
  };
}
