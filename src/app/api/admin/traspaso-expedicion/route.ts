import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import type { z } from "zod";

import { responderExcepcion } from "@/lib/admin/traspasoServidor";
import { conAdmin } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { llamarRpc } from "@/lib/maestros/supabase";
import {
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
