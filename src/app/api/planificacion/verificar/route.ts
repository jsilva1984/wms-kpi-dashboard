import { NextResponse } from "next/server";

import { conAdmin } from "@/lib/auth/sesion";
import { verificarPlanificacion } from "@/lib/planificacion/wms";
import { WmsError } from "@/lib/wms/cliente";

export const maxDuration = 120;

/**
 * GET /api/planificacion/verificar — solo admin. Entra al WMS con el usuario de planificación
 * (WMS_PLANIF_USER) y hace únicamente lecturas: sectores, pickers y pendientes de GR&T B2B y Ecom.
 */
export const GET = conAdmin(async () => {
  try {
    return NextResponse.json({ ok: true, ...(await verificarPlanificacion()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const codigo = err instanceof WmsError ? err.codigo : "ERROR";
    const mensaje = err instanceof Error ? err.message : "Error inesperado.";
    console.error("[planificacion] verificar", err);
    return NextResponse.json({ ok: false, codigo, mensaje }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
});
