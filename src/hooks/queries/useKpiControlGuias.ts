"use client";

import { useQuery } from "@tanstack/react-query";

import { pedir, reintentar, type InterlocalesApiError } from "@/hooks/queries/useInterlocales";
import type { Periodo } from "@/lib/expedicion/kpiControlGuias";
import {
  DetalleKpiResponseSchema,
  KPI_CONTROL_API,
  kpiControlKeys,
  KpiResponseSchema,
  type DetalleKpiResponse,
  type KpiResponse,
} from "@/schemas/expedicion/kpiControlGuias";

const CINCO_MINUTOS = 5 * 60_000;

/** Totales por mes y usuario de todo el histórico: cambiar de mes no vuelve a consultar. */
export function useKpiControlGuias() {
  return useQuery<KpiResponse, InterlocalesApiError>({
    queryKey: kpiControlKeys.resumen,
    queryFn: ({ signal }) => pedir(KPI_CONTROL_API.resumen, { method: "GET", signal }, KpiResponseSchema),
    staleTime: CINCO_MINUTOS,
    retry: reintentar,
  });
}

/** Una fila por guía del período; se pide recién al exportar. */
export const pedirDetalleKpi = (periodo: Periodo): Promise<DetalleKpiResponse> =>
  pedir(`${KPI_CONTROL_API.detalle}?${new URLSearchParams({ mes: periodo })}`, { method: "GET" }, DetalleKpiResponseSchema);
