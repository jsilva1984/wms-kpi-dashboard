// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { errorInterno, responderValidado } from "@/lib/admin/http";
import { respuestaAdminError } from "@/lib/auth/sesion";
import { recalcularDerivadosNoEcom } from "@/lib/maestros/recalcular";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { MaestrosEscrituraResponseSchema, type Recalculo } from "@/schemas/maestros/maestros";

/**
 * Helpers de las rutas /api/admin/maestros/*: mapeo de errores de RPC y la respuesta
 * estándar de escritura (cambio + recálculo de derivados).
 */

/** Código Postgres de violación de UNIQUE / FK / permiso. */
export const PG_UNIQUE = "23505";
export const PG_FK = "23503";
const PG_SIN_PRIVILEGIO = "42501";

/**
 * Error → respuesta `AdminError`:
 *  - 'SOLO_ADMIN' (o permiso denegado por RLS) → 403.
 *  - 'DATOS_INVALIDOS' → 400 con el `details` de la RPC como mensaje.
 *  - resto → 500 ERROR_INTERNO.
 */
export function respuestaErrorMaestros(contexto: string, err: unknown): Response {
  if (err instanceof ErrorSupabase) {
    if (err.menciona("SOLO_ADMIN") || err.code === PG_SIN_PRIVILEGIO) {
      return respuestaAdminError(
        "SOLO_ADMIN",
        "Solo los administradores pueden modificar los maestros.",
        403,
      );
    }
    if (err.menciona("DATOS_INVALIDOS")) {
      return respuestaAdminError(
        "DATOS_INVALIDOS",
        err.details?.trim() || "Los datos enviados no son válidos.",
        400,
      );
    }
  }
  return errorInterno(contexto, err);
}

/**
 * Recalcula los derivados y responde `MaestrosEscrituraResponse`. Si el cambio ya se guardó
 * pero el recálculo falla, se informa para que el admin use "Recalcular".
 */
export async function responderEscritura(
  supabase: SupabaseClient,
  contexto: string,
  mensaje: string,
  extra: { asignacionesBorradas?: number } = {},
): Promise<Response> {
  return responderConRecalculo(supabase, contexto, MaestrosEscrituraResponseSchema, (recalculo) => ({
    mensaje,
    ...extra,
    recalculo,
  }));
}

/**
 * Como `responderEscritura`, pero con un cuerpo propio: recalcula los derivados y responde
 * `armar(recalculo)` validado con `schema`. Mismo manejo de errores del recálculo.
 */
export async function responderConRecalculo<S extends z.ZodType>(
  supabase: SupabaseClient,
  contexto: string,
  schema: S,
  armar: (recalculo: Recalculo) => z.input<S>,
): Promise<Response> {
  let recalculo: Recalculo;
  try {
    recalculo = await recalcularDerivadosNoEcom(supabase);
  } catch (err) {
    if (err instanceof ErrorSupabase && err.menciona("SOLO_ADMIN")) {
      return respuestaErrorMaestros(contexto, err);
    }
    console.error(`[admin] ${contexto} (recálculo):`, err);
    return respuestaAdminError(
      "ERROR_INTERNO",
      "El cambio se guardó, pero no se pudieron recalcular canal, cliente y grupo de los pedidos. Usá \"Recalcular\".",
      500,
    );
  }
  return responderValidado(schema, armar(recalculo));
}

const PedidoQuerySchema = z.string().trim().min(1).max(50);

/** `?pedido=` validado, o la respuesta 400 a devolver. */
export function pedidoDeQuery(
  req: NextRequest,
): { ok: true; pedido: string } | { ok: false; respuesta: Response } {
  const parsed = PedidoQuerySchema.safeParse(req.nextUrl.searchParams.get("pedido") ?? "");
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: respuestaAdminError("DATOS_INVALIDOS", "Falta el N° de pedido (?pedido=).", 400),
    };
  }
  return { ok: true, pedido: parsed.data };
}
