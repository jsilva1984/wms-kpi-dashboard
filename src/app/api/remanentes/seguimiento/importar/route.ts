import { connection } from "next/server";
import { z } from "zod";

import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { permisosDe, responderErrorSeg } from "@/lib/seguimiento/rutas";
import { actualizarEstados, leerVista } from "@/lib/seguimiento/servidor";
import { ImportarSeguimientoBodySchema, SeguimientoResponseSchema } from "@/schemas/seguimiento/seguimiento";

/** ~150 contenedores × 2 consultas al WMS de a 6: 10 a 30 s. */
export const maxDuration = 300;

/**
 * POST /api/remanentes/seguimiento/importar — `ImportarSeguimientoBody` → `SeguimientoResponse` de la importación
 * nueva, ya con los estados consultados al WMS. Permiso `remanentes.seguimiento_importar`.
 * Si el WMS falla, la importación queda guardada sin estados (se reintenta con "Actualizar estados").
 */
export const POST = conPermiso("remanentes.seguimiento_importar", async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, ImportarSeguimientoBodySchema);
  if (!leido.ok) return leido.respuesta;
  const { archivo, filas } = leido.datos;
  const hojas: Record<string, number> = {};
  for (const f of filas) hojas[f.hoja] = (hojas[f.hoja] ?? 0) + 1;
  try {
    const id = z.uuid().parse(await llamarRpc(supabase, "seguimiento_importar", { p_archivo: archivo, p_hojas: hojas, p_filas: filas }));
    try {
      await actualizarEstados(supabase, id);
    } catch (err) {
      console.error("[seguimiento] estados al importar:", err);
    }
    return responderValidadoEn("seguimiento", "POST importar", SeguimientoResponseSchema, await leerVista(supabase, id, permisosDe(sesion)));
  } catch (err) {
    return responderErrorSeg("POST importar", err);
  }
});
