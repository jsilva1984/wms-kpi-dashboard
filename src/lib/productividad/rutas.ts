// Solo servidor.

import { z } from "zod";

import { responderError } from "@/lib/datos/http";

/** Helpers de las rutas de Productividad del CD. */

const MAX_MENSAJE = 1500;

export type CuerpoLeido<T> = { ok: true; datos: T } | { ok: false; respuesta: Response };

export function datosInvalidos(mensaje: string): Response {
  return responderError("DATOS_INVALIDOS", mensaje, 400);
}

/** Lee el body JSON y lo valida con `schema`. Vacío, no JSON o inválido → 400 DATOS_INVALIDOS. */
export async function leerCuerpo<T>(
  req: Request,
  schema: z.ZodType<T>,
): Promise<CuerpoLeido<T>> {
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return { ok: false, respuesta: datosInvalidos("No se pudo leer el cuerpo.") };
  }
  if (texto.trim() === "") return { ok: false, respuesta: datosInvalidos("Falta el cuerpo.") };

  let json: unknown;
  try {
    json = JSON.parse(texto) as unknown;
  } catch {
    return { ok: false, respuesta: datosInvalidos("El cuerpo no es JSON válido.") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // El Excel puede traer miles de filas inválidas: se recorta el detalle.
    const detalle = z.prettifyError(parsed.error);
    const mensaje =
      detalle.length > MAX_MENSAJE ? `${detalle.slice(0, MAX_MENSAJE)}… (${parsed.error.issues.length} errores)` : detalle;
    return { ok: false, respuesta: datosInvalidos(mensaje) };
  }
  return { ok: true, datos: parsed.data };
}
