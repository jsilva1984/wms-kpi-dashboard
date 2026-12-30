// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { TODOS, type Periodo } from "@/lib/expedicion/kpiControlGuias";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  DetalleKpiResponseSchema,
  KpiResponseSchema,
  type DetalleKpiResponse,
  type KpiResponse,
} from "@/schemas/expedicion/kpiControlGuias";

/** Lecturas del KPI de control de guías: solo por RPC, que controlan el permiso. */

export const puedeVerKpiControl = (s: Sesion): boolean => puede(s, "expedicion.kpi_control_guias");

async function llamar<S extends z.ZodType>(
  supabase: SupabaseClient,
  rpc: string,
  args: Record<string, unknown>,
  armar: (datos: unknown) => unknown,
  esquema: S,
): Promise<z.output<S>> {
  const { data, error } = await supabase.rpc(rpc, args);
  if (error) throw new ErrorSupabase(`rpc ${rpc}`, error);
  return esquema.parse(armar(data));
}

export const leerKpiControl = (supabase: SupabaseClient): Promise<KpiResponse> =>
  llamar(supabase, "expedicion_kpi_control_guias", {}, (filas) => ({ filas }), KpiResponseSchema);

export const leerDetalleKpi = (supabase: SupabaseClient, periodo: Periodo): Promise<DetalleKpiResponse> =>
  llamar(
    supabase,
    "expedicion_kpi_control_guias_detalle",
    { p_mes: periodo === TODOS ? null : periodo },
    (guias) => ({ guias }),
    DetalleKpiResponseSchema,
  );
