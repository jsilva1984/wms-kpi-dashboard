"use client";

import { useQuery } from "@tanstack/react-query";
import {
  OVERVIEW_ENDPOINT,
  OverviewResponseSchema,
  overviewQueryKey,
  type OverviewResponse,
} from "@/schemas/wms/overview";

async function fetchOverview(signal: AbortSignal): Promise<OverviewResponse> {
  const res = await fetch(OVERVIEW_ENDPOINT, { signal, cache: "no-store" });
  if (!res.ok) {
    throw new Error(`WMS overview respondió ${res.status}`);
  }
  // Doble validación: el proxy ya valida contra el WMS; aquí blindamos el contrato cliente.
  return OverviewResponseSchema.parse(await res.json());
}

/** KPIs vivos del Resumen Ejecutivo. Refresca cada 60 s; staleTime global = 2 min. */
export function useOverview() {
  return useQuery({
    queryKey: overviewQueryKey,
    queryFn: ({ signal }) => fetchOverview(signal),
    refetchInterval: 60_000,
  });
}
