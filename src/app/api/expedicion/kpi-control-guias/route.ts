import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderErrorControl, responderExcepcionControl } from "@/lib/expedicion/controlServidor";
import { responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { leerKpiControl, puedeVerKpiControl } from "@/lib/expedicion/kpiControlGuiasServidor";
import { KpiResponseSchema } from "@/schemas/expedicion/kpiControlGuias";

/** GET → `KpiResponse`: totales por mes y usuario. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerKpiControl(sesion)) {
    return responderErrorControl("SIN_PERMISO", "No tenés permiso para ver el KPI de control de guías.");
  }
  try {
    return responderValidado("GET kpi-control-guias", KpiResponseSchema, await leerKpiControl(supabase));
  } catch (err) {
    return responderExcepcionControl("GET kpi-control-guias", err);
  }
});
