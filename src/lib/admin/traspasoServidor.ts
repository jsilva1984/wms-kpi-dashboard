import { NextResponse } from "next/server";
import type { z } from "zod";

import { ErrorSupabase } from "@/lib/maestros/supabase";
import type { ErrorTraspasoSchema } from "@/schemas/expedicion/traspaso";

type CuerpoError = z.infer<typeof ErrorTraspasoSchema>;

const responderError = (error: CuerpoError["error"], mensaje: string, status: number): Response =>
  NextResponse.json<CuerpoError>({ error, mensaje }, { status, headers: { "Cache-Control": "no-store" } });

/** Cualquier excepción de los traspasos → respuesta de error del contrato. */
export function responderExcepcion(contexto: string, err: unknown): Response {
  if (err instanceof ErrorSupabase) {
    const detalle = err.details?.trim();
    if (err.code === "42501") return responderError("SIN_PERMISO", detalle || "No tenés permiso para hacer el traspaso.", 403);
    if (err.code === "22023") return responderError("INVALIDO", detalle || err.message, 400);
    if (err.code === "P0001") return responderError("CONFLICTO", detalle || err.message, 409);
    // El administrador necesita el error de Postgres para corregir el archivo.
    console.error(`[traspaso] ${contexto}: ${err.message}`);
    return responderError("ERROR", detalle ? `${err.message}. ${detalle}` : err.message, 500);
  }
  console.error(`[traspaso] ${contexto}:`, err);
  return responderError("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
}
