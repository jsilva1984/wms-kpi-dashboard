import { connection } from "next/server";
import { z } from "zod";

import { leerBody } from "@/lib/admin/http";
import { conAdmin } from "@/lib/auth/sesion";
import { fmtEntero } from "@/lib/format";
import { responderEscritura, respuestaErrorMaestros } from "@/lib/maestros/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { ImportarGruposInputSchema } from "@/schemas/maestros/maestros";

export const maxDuration = 60;

const CONTEXTO = "POST /api/admin/maestros/grupos";

const ResultadoRpcSchema = z.object({
  grupos: z.number().int().nonnegative(),
  miembros: z.number().int().nonnegative(),
  asignaciones_borradas: z.number().int().nonnegative(),
});

/**
 * POST /api/admin/maestros/grupos — `ImportarGruposInput`.
 * Reemplazo total de membresías (RPC `maestros_reemplazar_grupos`) y recálculo de derivados.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const body = await leerBody(req, ImportarGruposInputSchema);
  if (!body.ok) return body.respuesta;

  let r: z.infer<typeof ResultadoRpcSchema>;
  try {
    const crudo = await llamarRpc(supabase, "maestros_reemplazar_grupos", {
      p_filas: body.data.filas,
    });
    r = ResultadoRpcSchema.parse(crudo);
  } catch (err) {
    return respuestaErrorMaestros(CONTEXTO, err);
  }

  let mensaje = `${fmtEntero.format(r.grupos)} grupos con ${fmtEntero.format(r.miembros)} miembros cargados.`;
  if (r.asignaciones_borradas > 0) {
    mensaje += ` Se borraron ${fmtEntero.format(r.asignaciones_borradas)} asignaciones manuales de grupos que ya no existen.`;
  }
  return responderEscritura(supabase, CONTEXTO, mensaje, {
    asignacionesBorradas: r.asignaciones_borradas,
  });
});
