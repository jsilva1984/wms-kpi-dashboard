import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse } from "next/server";
import type { z } from "zod";

import { conAdmin } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";
import {
  ErrorTraspasoSchema,
  EstadoTraspasoSchema,
  ImportarTraspasoResponseSchema,
  PasoTraspasoBodySchema,
} from "@/schemas/expedicion/traspaso";

export const maxDuration = 60;

/**
 * /api/admin/traspaso-expedicion (solo administradores)
 *  - GET  → `EstadoTraspaso`.
 *  - POST `PasoTraspasoBody` → iniciar y cerrar: `EstadoTraspaso`; importar: `{ filas }`.
 */

type CuerpoError = z.infer<typeof ErrorTraspasoSchema>;

const responderError = (error: CuerpoError["error"], mensaje: string, status: number): Response =>
  NextResponse.json<CuerpoError>({ error, mensaje }, { status, headers: { "Cache-Control": "no-store" } });

function responderExcepcion(contexto: string, err: unknown): Response {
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

async function responderEstado(supabase: SupabaseClient, contexto: string): Promise<Response> {
  const estado = await llamarRpc(supabase, "expedicion_traspaso_estado", {});
  return responderValidado(contexto, EstadoTraspasoSchema, estado as z.input<typeof EstadoTraspasoSchema>);
}

export const GET = conAdmin(async (_req, { supabase }) => {
  await connection();
  try {
    return await responderEstado(supabase, "GET traspaso-expedicion");
  } catch (err) {
    return responderExcepcion("GET", err);
  }
});

export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const cuerpo = await leerCuerpo(req, PasoTraspasoBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  const paso = cuerpo.valor;
  const contexto = `POST traspaso-expedicion ${paso.paso}`;
  try {
    if (paso.paso === "importar") {
      const filas = await llamarRpc(supabase, "expedicion_traspaso_importar", { p_tipo: paso.tipo, p_filas: paso.filas });
      return responderValidado(contexto, ImportarTraspasoResponseSchema, { filas: filas as number });
    }
    if (paso.paso === "iniciar") await llamarRpc(supabase, "expedicion_traspaso_iniciar", {});
    else await llamarRpc(supabase, "expedicion_traspaso_cerrar", { p_movimiento: paso.ultimoMovimiento });
    return await responderEstado(supabase, contexto);
  } catch (err) {
    return responderExcepcion(contexto, err);
  }
});
