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
  grupos_nuevos: z.number().int().nonnegative().default(0),
  existentes: z.number().int().nonnegative().default(0),
  asignaciones_borradas: z.number().int().nonnegative(),
});

/**
 * POST /api/admin/maestros/grupos — `ImportarGruposInput`.
 * Agrega sin borrar (RPC `maestros_reemplazar_grupos`, nombre histórico): crea los grupos nuevos e
 * inserta solo las membresías que no existen. Después recalcula derivados.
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

  let mensaje = `${fmtEntero.format(r.miembros)} ${r.miembros === 1 ? "membresía nueva agregada" : "membresías nuevas agregadas"}`;
  if (r.grupos_nuevos > 0) {
    mensaje += ` (${fmtEntero.format(r.grupos_nuevos)} ${r.grupos_nuevos === 1 ? "grupo nuevo" : "grupos nuevos"})`;
  }
  mensaje += ".";
  if (r.existentes > 0) {
    mensaje += ` ${fmtEntero.format(r.existentes)} ya ${r.existentes === 1 ? "existía" : "existían"} y no se tocaron.`;
  }
  return responderEscritura(supabase, CONTEXTO, mensaje, {
    asignacionesBorradas: r.asignaciones_borradas,
  });
});
