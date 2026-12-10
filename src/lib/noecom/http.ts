// Solo servidor.

import type { NextRequest } from "next/server";
import { z } from "zod";

import type { RouteCtx } from "@/lib/auth/sesion";
import {
  responderError,
  responderValidadoEn,
  rutaDatos,
  validarRangoFechas,
  type ErrorDatos,
} from "@/lib/datos/http";
import type { Permiso } from "@/schemas/auth/permisos";
import {
  FiltrosResumenSchema,
  MERCADERIA_DEFAULT,
  MercaderiaSchema,
  PARAM_MERCADERIA,
  type FiltrosResumen,
  type Mercaderia,
} from "@/schemas/noecom/noecom";

/**
 * Helpers HTTP de /api/noecom/*. Lo genérico vive en `@/lib/datos/http`;
 * acá quedan los wrappers con prefijo `[noecom]` y los filtros propios del Resumen.
 */

export { responderError };

export type NoecomError = ErrorDatos;

/** Valida `datos` con el schema del contrato; fuera de contrato → 500 ERROR_INTERNO. */
export function responderValidado<S extends z.ZodType>(
  contexto: string,
  schema: S,
  datos: z.input<S>,
): Response {
  return responderValidadoEn("noecom", contexto, schema, datos);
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
  return rutaDatos("noecom", permiso, contexto, handler);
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
  const rangoInvalido = validarRangoFechas(f.desde, f.hasta);
  if (rangoInvalido) return { ok: false, respuesta: rangoInvalido };
  return { ok: true, filtros: f };
}

/* ---------------- Mercadería (Producto / Insumos) ---------------- */

export type MercaderiaLeida = { ok: true; mercaderia: Mercaderia } | { ok: false; respuesta: Response };

/**
 * Query `mercaderia=producto|insumos` → `Mercaderia`. Ausente o vacío → `producto`;
 * cualquier otro valor → 400 DATOS_INVALIDOS. Se pasa a la SQL como `p_mercaderia`.
 */
export function leerMercaderia(sp: URLSearchParams): MercaderiaLeida {
  const crudo = sp.get(PARAM_MERCADERIA);
  if (crudo === null || crudo === "") return { ok: true, mercaderia: MERCADERIA_DEFAULT };
  const parsed = MercaderiaSchema.safeParse(crudo);
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: responderError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400),
    };
  }
  return { ok: true, mercaderia: parsed.data };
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
