import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import { tieneAlgunPermiso } from "@/lib/ingesta/rutas";
import { leerCuerpo } from "@/lib/productividad/rutas";
import type { AuthError, Sesion } from "@/schemas/auth/permisos";
import {
  AGRUPACIONES_DEFAULT,
  AgrupacionSchema,
  ConfigProductividadResponseSchema,
  ConfigProductividadSchema,
  HORARIO_DEFAULT,
  HorarioSchema,
  type ConfigProductividadResponse,
} from "@/schemas/productividad/productividad";

const FilaConfigSchema = z.object({
  horario: z.unknown(),
  agrupaciones: z.unknown(),
  actualizado_en: z.string().nullable(),
});

/** Lee la fila única de productividad_config; valores inválidos o vacíos → los del reporte. */
async function leerConfig(supabase: SupabaseClient, sesion: Sesion): Promise<ConfigProductividadResponse> {
  const { data, error } = await supabase
    .from("productividad_config")
    .select("horario, agrupaciones, actualizado_en")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(`productividad_config: ${error.message}`);
  const fila = data ? FilaConfigSchema.parse(data) : null;
  const horario = HorarioSchema.safeParse(fila?.horario);
  const agrupaciones = z.array(AgrupacionSchema).safeParse(fila?.agrupaciones);
  return {
    horario: horario.success ? horario.data : HORARIO_DEFAULT,
    agrupaciones: agrupaciones.success ? agrupaciones.data : AGRUPACIONES_DEFAULT,
    actualizadoEn: fila?.actualizado_en ? new Date(fila.actualizado_en).toISOString() : null,
    puedeConfigurar: puede(sesion, "productividad.configurar"),
  };
}

/** GET /api/productividad/config → `ConfigProductividadResponse` (cualquier permiso de productividad). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!tieneAlgunPermiso(sesion, "productividad")) {
    return NextResponse.json<AuthError>({ error: "SIN_PERMISO" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  try {
    return responderValidadoEn("productividad", "GET config", ConfigProductividadResponseSchema, await leerConfig(supabase, sesion));
  } catch (err) {
    console.error("[productividad] GET config:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});

/**
 * PUT /api/productividad/config — body `ConfigProductividad` (horario y agrupaciones comunes).
 * Permiso `productividad.configurar` (la RPC también lo valida). Responde la config guardada.
 */
export const PUT = conPermiso("productividad.configurar", async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, ConfigProductividadSchema);
  if (!leido.ok) return leido.respuesta;
  try {
    const { error } = await supabase.rpc("productividad_guardar_config", {
      p_horario: leido.datos.horario,
      p_agrupaciones: leido.datos.agrupaciones,
    });
    if (error) throw new Error(`productividad_guardar_config: ${error.message}`);
    return responderValidadoEn("productividad", "PUT config", ConfigProductividadResponseSchema, await leerConfig(supabase, sesion));
  } catch (err) {
    console.error("[productividad] PUT config:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});
