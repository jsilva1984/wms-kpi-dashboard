"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { pedir, reintentar, type InterlocalesApiError } from "@/hooks/queries/useInterlocales";
import {
  CONTROL_API,
  controlKeys,
  EscaneosQuerySchema,
  EscaneosResponseSchema,
  type EscaneosResponse,
} from "@/schemas/expedicion/controlBultos";

const UN_MINUTO = 60_000;

/** Controles iniciados en el rango. Se refresca sola cada minuto. Con un rango inválido no consulta. */
export function useEscaneos(desde: string, hasta: string) {
  return useQuery<EscaneosResponse, InterlocalesApiError>({
    queryKey: controlKeys.escaneos(desde, hasta),
    queryFn: ({ signal }) =>
      pedir(
        `${CONTROL_API.escaneos}?${new URLSearchParams({ desde, hasta })}`,
        { method: "GET", signal },
        EscaneosResponseSchema
      ),
    enabled: EscaneosQuerySchema.safeParse({ desde, hasta }).success,
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    placeholderData: keepPreviousData,
    retry: reintentar,
  });
}
