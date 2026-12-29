"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { conJson, InterlocalesApiError, pedir, reintentar } from "@/hooks/queries/useInterlocales";
import {
  DespachadosQuerySchema,
  DespachadosResponseSchema,
  DetalleHojaResponseSchema,
  DisponiblesResponseSchema,
  GuardarHojaResponseSchema,
  HOJAS_API,
  hojasKeys,
  HojasResponseSchema,
  OkHojaResponseSchema,
  type DespachadosResponse,
  type DetalleHojaResponse,
  type DisponiblesResponse,
  type GuardarHojaBody,
  type GuardarHojaResponse,
  type HojasResponse,
} from "@/schemas/expedicion/hojasRuta";
import { interlocalesKeys } from "@/schemas/expedicion/interlocales";

const UN_MINUTO = 60_000;

/** El pedido salió pero no se sabe si el servidor lo aplicó (se cortó la conexión o respondió algo ilegible). */
export const resultadoIncierto = (e: unknown): boolean =>
  e instanceof InterlocalesApiError && e.codigo === null && !(e.status >= 400 && e.status < 500);

/* ---------------- GET ---------------- */

/** Locales con envíos y hojas creadas. Se refresca sola cada minuto. */
export function useHojas() {
  return useQuery<HojasResponse, InterlocalesApiError>({
    queryKey: hojasKeys.lista,
    queryFn: ({ signal }) => pedir(HOJAS_API.base, { method: "GET", signal }, HojasResponseSchema),
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    retry: reintentar,
  });
}

/** Envíos de un local; con `hoja` suma los de esa hoja. Al cerrar no se guarda: la selección inicial sale de datos frescos. */
export function useDisponibles(local: string, hoja: number | null) {
  return useQuery<DisponiblesResponse, InterlocalesApiError>({
    queryKey: hojasKeys.disponibles(local, hoja),
    queryFn: ({ signal }) => {
      const q = new URLSearchParams({ local });
      if (hoja !== null) q.set("hoja", String(hoja));
      return pedir(`${HOJAS_API.disponibles}?${q}`, { method: "GET", signal }, DisponiblesResponseSchema);
    },
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    gcTime: 0,
    retry: reintentar,
  });
}

/** Siempre del servidor: es lo que se imprime. */
export const pedirDetalleHoja = (id: number, signal?: AbortSignal): Promise<DetalleHojaResponse> =>
  pedir(HOJAS_API.una(id), { method: "GET", signal }, DetalleHojaResponseSchema);

/** Para "Ver". null = cerrado. */
export function useDetalleHoja(id: number | null) {
  return useQuery<DetalleHojaResponse, InterlocalesApiError>({
    queryKey: hojasKeys.detalle(id ?? 0),
    queryFn: ({ signal }) => pedirDetalleHoja(id ?? 0, signal),
    enabled: id !== null,
    staleTime: UN_MINUTO,
    retry: reintentar,
  });
}

/** Interlocales despachados. Con un rango inválido no consulta. */
export function useDespachados(desde: string, hasta: string) {
  return useQuery<DespachadosResponse, InterlocalesApiError>({
    queryKey: hojasKeys.despachados(desde, hasta),
    queryFn: ({ signal }) =>
      pedir(
        `${HOJAS_API.despachados}?${new URLSearchParams({ desde, hasta })}`,
        { method: "GET", signal },
        DespachadosResponseSchema
      ),
    enabled: DespachadosQuerySchema.safeParse({ desde, hasta }).success,
    staleTime: UN_MINUTO,
    placeholderData: keepPreviousData,
    retry: reintentar,
  });
}

/* ---------------- Escrituras (sin reintentos: un alta repetida crearía otra hoja) ---------------- */

/** Imprimir despacha interlocales y anular los libera: las dos pantallas se actualizan juntas. */
export function useRefrescarHojas() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: hojasKeys.todo });
    void qc.invalidateQueries({ queryKey: interlocalesKeys.todo });
  };
}

export interface GuardarHojaVars {
  datos: GuardarHojaBody;
  /** null = alta. */
  edicion: { id: number; version: number } | null;
}

export function useGuardarHoja() {
  const refrescar = useRefrescarHojas();
  return useMutation<GuardarHojaResponse, InterlocalesApiError, GuardarHojaVars>({
    mutationKey: [...hojasKeys.todo, "guardar"],
    mutationFn: ({ datos, edicion }) =>
      edicion
        ? pedir(
            HOJAS_API.una(edicion.id),
            conJson("PUT", { version: edicion.version, datos }),
            GuardarHojaResponseSchema
          )
        : pedir(HOJAS_API.base, conJson("POST", datos), GuardarHojaResponseSchema),
    retry: false,
    onSettled: refrescar,
  });
}

export interface VersionHojaVars {
  id: number;
  version: number;
}

/** Registra la impresión (primera o repetida). No imprime el papel. */
export function useImprimirHoja() {
  const refrescar = useRefrescarHojas();
  return useMutation<{ ok: true }, InterlocalesApiError, VersionHojaVars>({
    mutationKey: [...hojasKeys.todo, "imprimir"],
    mutationFn: ({ id, version }) => pedir(HOJAS_API.imprimir(id), conJson("POST", { version }), OkHojaResponseSchema),
    retry: false,
    onSettled: refrescar,
  });
}

export function useAnularHoja() {
  const refrescar = useRefrescarHojas();
  return useMutation<{ ok: true }, InterlocalesApiError, VersionHojaVars>({
    mutationKey: [...hojasKeys.todo, "anular"],
    mutationFn: ({ id, version }) => pedir(HOJAS_API.anular(id), conJson("POST", { version }), OkHojaResponseSchema),
    retry: false,
    onSettled: refrescar,
  });
}
