import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderErrorControl, responderExcepcionControl } from "@/lib/expedicion/controlServidor";
import { responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { leerDetalleKpi, puedeVerKpiControl } from "@/lib/expedicion/kpiControlGuiasServidor";
import { DetalleKpiQuerySchema, DetalleKpiResponseSchema } from "@/schemas/expedicion/kpiControlGuias";

/** GET ?mes=YYYY-MM|todos → `DetalleKpiResponse`: una fila por control, para el Excel. */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerKpiControl(sesion)) {
    return responderErrorControl("SIN_PERMISO", "No tenés permiso para ver el KPI de control de guías.");
  }
  const q = DetalleKpiQuerySchema.safeParse({ mes: req.nextUrl.searchParams.get("mes") ?? "" });
  if (!q.success) return responderErrorControl("INVALIDO", "Mes inválido.");
  try {
    return responderValidado("GET kpi-control-guias/detalle", DetalleKpiResponseSchema, await leerDetalleKpi(supabase, q.data.mes));
  } catch (err) {
    return responderExcepcionControl("GET kpi-control-guias/detalle", err);
  }
});
