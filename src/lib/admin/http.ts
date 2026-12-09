import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { respuestaAdminError } from "@/lib/auth/sesion";

/**
 * Helpers HTTP compartidos por las rutas /api/admin/*.
 * Todas las respuestas llevan `Cache-Control: no-store`.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

/** Resultado de leer y validar el body de un request. */
export type BodyValidado<T> =
  | { ok: true; data: T }
  | { ok: false; respuesta: Response };

/**
 * Lee el body JSON y lo valida con `schema`.
 * JSON inválido o datos que no cumplen el schema → 400 DATOS_INVALIDOS.
 */
export async function leerBody<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
): Promise<BodyValidado<z.output<S>>> {
  let crudo: unknown;
  try {
    crudo = await req.json();
  } catch {
    return {
      ok: false,
      respuesta: respuestaAdminError(
        "DATOS_INVALIDOS",
        "El cuerpo de la petición no es JSON válido.",
        400,
      ),
    };
  }

  const parsed = schema.safeParse(crudo);
  if (!parsed.success) {
    return {
      ok: false,
      respuesta: respuestaAdminError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Valida `datos` con el schema del contrato antes de enviarlos.
 * Si no cumple (error de mapeo o dato inesperado en la DB) → 500 ERROR_INTERNO.
 */
export function responderValidado<S extends z.ZodType>(
  schema: S,
  datos: unknown,
  status = 200,
): Response {
  const parsed = schema.safeParse(datos);
  if (!parsed.success) {
    console.error("[admin] Respuesta fuera de contrato:", z.prettifyError(parsed.error));
    return respuestaAdminError(
      "ERROR_INTERNO",
      "Los datos leídos no cumplen el contrato esperado.",
      500,
    );
  }
  return NextResponse.json(parsed.data, { status, headers: SIN_CACHE });
}

/** 500 ERROR_INTERNO con log en server (sin filtrar detalles al cliente). */
export function errorInterno(contexto: string, causa: unknown): Response {
  console.error(`[admin] ${contexto}:`, causa);
  return respuestaAdminError(
    "ERROR_INTERNO",
    "Ocurrió un error inesperado. Intentá de nuevo.",
    500,
  );
}

const UuidSchema = z.uuid();

/** `true` si `valor` es un UUID válido. */
export function esUuid(valor: string): boolean {
  return UuidSchema.safeParse(valor).success;
}

/** 400 DATOS_INVALIDOS estándar para un id de ruta que no es UUID. */
export function idInvalido(): Response {
  return respuestaAdminError("DATOS_INVALIDOS", "El identificador no es un UUID válido.", 400);
}

/** Error de Postgres/PostgREST mínimo que nos interesa. */
export type ErrorPg = { code?: string; message: string; details?: string | null };

/** `true` si el error (o su detalle) menciona `marca` (p. ej. 'AUTO_DEGRADACION'). */
export function errorMenciona(error: ErrorPg, marca: string): boolean {
  return error.message.includes(marca) || (error.details ?? "").includes(marca);
}
