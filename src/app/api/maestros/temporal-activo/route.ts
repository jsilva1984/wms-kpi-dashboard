import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import { leerActivo } from "@/lib/maestros/temporalesServidor";
import { TemporalActivoResponseSchema } from "@/schemas/maestros/temporales";

/**
 * GET /api/maestros/temporal-activo — `TemporalActivoResponse`: el grupo temporal vigente (banner de
 * No Ecom y Planificar pedidos). Cualquier usuario logueado; la RLS filtra: quien no es lector de
 * No Ecom no ve filas y recibe `{ activo: null }`.
 */
export const GET = conSesion(async (_req, { supabase }) => {
  await connection();
  try {
    const cuerpo = await leerActivo(supabase);
    return responderValidadoEn("maestros", "GET temporal-activo", TemporalActivoResponseSchema, cuerpo);
  } catch (err) {
    console.error("[maestros] GET temporal-activo:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});
