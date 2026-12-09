import { connection } from "next/server";
import { z } from "zod";

import { leerBody } from "@/lib/admin/http";
import { conAdmin } from "@/lib/auth/sesion";
import { fmtEntero } from "@/lib/format";
import { responderEscritura, respuestaErrorMaestros } from "@/lib/maestros/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { ImportarClientesInputSchema } from "@/schemas/maestros/maestros";

export const maxDuration = 60;

const CONTEXTO = "POST /api/admin/maestros/clientes";

/**
 * POST /api/admin/maestros/clientes — `ImportarClientesInput`.
 * Reemplazo total del maestro (RPC `maestros_reemplazar_clientes`) y recálculo de derivados.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const body = await leerBody(req, ImportarClientesInputSchema);
  if (!body.ok) return body.respuesta;

  let cargados: number;
  try {
    const crudo = await llamarRpc(supabase, "maestros_reemplazar_clientes", {
      p_filas: body.data.filas,
    });
    cargados = z.number().int().nonnegative().parse(crudo);
  } catch (err) {
    return respuestaErrorMaestros(CONTEXTO, err);
  }

  return responderEscritura(
    supabase,
    CONTEXTO,
    `${fmtEntero.format(cargados)} ${cargados === 1 ? "cliente cargado" : "clientes cargados"}.`,
  );
});
