"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { conJson, pedir, reintentar, type InterlocalesApiError } from "@/hooks/queries/useInterlocales";
import {
  EliminarModeloResponseSchema,
  GENERADOR_API,
  generadorKeys,
  ModeloDetalleSchema,
  ModelosResponseSchema,
  type GuardarModeloBody,
  type ModeloDetalle,
  type ModeloResumen,
} from "@/schemas/expedicion/generador";

const UN_MINUTO = 60_000;

/** Modelos guardados, por nombre y sin sus datos. */
export function useModelos() {
  return useQuery<{ modelos: ModeloResumen[] }, InterlocalesApiError>({
    queryKey: generadorKeys.lista,
    queryFn: ({ signal }) => pedir(GENERADOR_API.base, { method: "GET", signal }, ModelosResponseSchema),
    staleTime: UN_MINUTO,
    retry: reintentar,
  });
}

/** Un modelo con sus datos. Siempre se vuelve a pedir al abrirlo: otra persona lo puede haber cambiado. */
export function useModelo(id: number | null) {
  return useQuery<ModeloDetalle, InterlocalesApiError>({
    queryKey: generadorKeys.uno(id ?? 0),
    queryFn: ({ signal }) => pedir(GENERADOR_API.uno(id ?? 0), { method: "GET", signal }, ModeloDetalleSchema),
    enabled: id !== null,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: reintentar,
  });
}

export interface GuardarModeloVars {
  modelo: GuardarModeloBody;
  /** null = modelo nuevo. */
  edicion: { id: number; version: number } | null;
}

export function useGuardarModelo() {
  const qc = useQueryClient();
  return useMutation<ModeloDetalle, InterlocalesApiError, GuardarModeloVars>({
    mutationFn: ({ modelo, edicion }) =>
      edicion
        ? pedir(GENERADOR_API.uno(edicion.id), conJson("PUT", { version: edicion.version, modelo }), ModeloDetalleSchema)
        : pedir(GENERADOR_API.base, conJson("POST", modelo), ModeloDetalleSchema),
    retry: false,
    onSuccess: (m) => qc.setQueryData(generadorKeys.uno(m.id), m),
    onSettled: () => qc.invalidateQueries({ queryKey: generadorKeys.lista }),
  });
}

export function useEliminarModelo() {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, InterlocalesApiError, { id: number; version: number }>({
    mutationFn: ({ id, version }) =>
      pedir(GENERADOR_API.uno(id), conJson("DELETE", { version }), EliminarModeloResponseSchema),
    retry: false,
    onSuccess: (_r, { id }) => qc.removeQueries({ queryKey: generadorKeys.uno(id) }),
    onSettled: () => qc.invalidateQueries({ queryKey: generadorKeys.lista }),
  });
}
