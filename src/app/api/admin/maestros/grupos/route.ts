import { connection } from "next/server";
import { z } from "zod";

import { leerBody } from "@/lib/admin/http";
import { conAdmin } from "@/lib/auth/sesion";
import { fmtEntero } from "@/lib/format";
import { responderEscritura, respuestaErrorMaestros } from "@/lib/maestros/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { FijarGruposClientesInputSchema, ImportarGruposInputSchema } from "@/schemas/maestros/maestros";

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

const CONTEXTO_PUT = "PUT /api/admin/maestros/grupos";

const ResultadoFijarSchema = z.object({
  clientes: z.number().int().nonnegative(),
  grupos_nuevos: z.number().int().nonnegative(),
  quitadas: z.number().int().nonnegative(),
  agregadas: z.number().int().nonnegative(),
});

const plural = (n: number, uno: string, varios: string) => `${fmtEntero.format(n)} ${n === 1 ? uno : varios}`;

/**
 * PUT /api/admin/maestros/grupos — `FijarGruposClientesInput`.
 * Cada cliente del body queda exactamente con los grupos indicados (quitar / mover). Los demás
 * clientes no se tocan. Después recalcula derivados.
 */
export const PUT = conAdmin(async (req, { supabase }) => {
  await connection();
  const body = await leerBody(req, FijarGruposClientesInputSchema);
  if (!body.ok) return body.respuesta;

  let r: z.infer<typeof ResultadoFijarSchema>;
  try {
    const crudo = await llamarRpc(supabase, "maestros_grupos_fijar_clientes", {
      p_filas: body.data.clientes,
    });
    r = ResultadoFijarSchema.parse(crudo);
  } catch (err) {
    return respuestaErrorMaestros(CONTEXTO_PUT, err);
  }

  let mensaje: string;
  if (r.quitadas === 0 && r.agregadas === 0) {
    mensaje = `Sin cambios: ${r.clientes === 1 ? "el cliente ya tenía" : "los clientes ya tenían"} esos grupos.`;
  } else {
    const partes: string[] = [];
    if (r.agregadas > 0) partes.push(plural(r.agregadas, "membresía agregada", "membresías agregadas"));
    if (r.quitadas > 0) partes.push(plural(r.quitadas, "membresía quitada", "membresías quitadas"));
    mensaje = `${plural(r.clientes, "cliente actualizado", "clientes actualizados")}: ${partes.join(", ")}`;
    if (r.grupos_nuevos > 0) mensaje += ` (${plural(r.grupos_nuevos, "grupo nuevo", "grupos nuevos")})`;
    mensaje += ".";
  }
  return responderEscritura(supabase, CONTEXTO_PUT, mensaje);
});
