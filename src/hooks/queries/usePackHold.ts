"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { conJson, type InterlocalesApiError, pedir, reintentar } from "@/hooks/queries/useInterlocales";
import {
  ActualizarResponseSchema,
  CrearPlanResponseSchema,
  DetalleGuiaSchema,
  EventosResponseSchema,
  GuiasResponseSchema,
  LayoutResponseSchema,
  OkSchema,
  PACK_HOLD_API,
  packHoldKeys,
  PlanesResponseSchema,
  ResultadoSchema,
  ZonasResponseSchema,
  type ActualizarResponse,
  type CrearPlanResponse,
  type DetalleGuia,
  type EventosResponse,
  type FilaLayout,
  type GuiasResponse,
  type LayoutResponse,
  type PlanesResponse,
  type Resultado,
  type ZonasResponse,
} from "@/schemas/pack-hold/packHold";

type Err = InterlocalesApiError;
const UN_MINUTO = 60_000;
/** Con mala señal una lectura del handheld puede quedar colgada: se corta y se avisa. */
const ESPERA_LECTURA_MS = 30_000;

const leer =
  <T>(url: string, schema: z.ZodType<T>) =>
  ({ signal }: { signal: AbortSignal }): Promise<T> =>
    pedir(url, { method: "GET", signal }, schema);

/* ---------------- Lecturas ---------------- */

export const useGuiasPackHold = () =>
  useQuery<GuiasResponse, Err>({
    queryKey: packHoldKeys.guias,
    queryFn: leer(PACK_HOLD_API.guias, GuiasResponseSchema),
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    retry: reintentar,
  });

export const useDetalleGuia = (cabId: number) =>
  useQuery<DetalleGuia, Err>({
    queryKey: packHoldKeys.guia(cabId),
    queryFn: leer(PACK_HOLD_API.guia(cabId), DetalleGuiaSchema),
    staleTime: 5 * UN_MINUTO,
    retry: reintentar,
  });

export const usePlanesPackHold = () =>
  useQuery<PlanesResponse, Err>({
    queryKey: packHoldKeys.planes,
    queryFn: leer(PACK_HOLD_API.planes, PlanesResponseSchema),
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    retry: reintentar,
  });

/** Planes para despachar. Otro handheld puede estar juntando el mismo. */
export const usePlanesActivos = () =>
  useQuery<PlanesResponse, Err>({
    queryKey: packHoldKeys.planesActivos,
    queryFn: leer(PACK_HOLD_API.planesActivos, PlanesResponseSchema),
    staleTime: 0,
    refetchInterval: 20_000,
    retry: reintentar,
    networkMode: "always",
  });

export const useZonasPackHold = () =>
  useQuery<ZonasResponse, Err>({
    queryKey: packHoldKeys.zonas,
    queryFn: leer(PACK_HOLD_API.zonas, ZonasResponseSchema),
    staleTime: UN_MINUTO,
    retry: reintentar,
  });

export const useEventosPackHold = () =>
  useQuery<EventosResponse, Err>({
    queryKey: packHoldKeys.eventos,
    queryFn: leer(PACK_HOLD_API.eventos, EventosResponseSchema),
    staleTime: UN_MINUTO,
    retry: reintentar,
  });

/* ---------------- Cambios ---------------- */

/** Cualquier cambio mueve guías, planes, zonas y eventos a la vez. */
function useCambio<V, T>(nombre: string, pedido: (v: V) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation<T, Err, V>({
    mutationKey: [...packHoldKeys.todo, nombre],
    mutationFn: pedido,
    retry: false,
    networkMode: "always",
    onSettled: () => void qc.invalidateQueries({ queryKey: packHoldKeys.todo }),
  });
}

const mandar = <T>(url: string, body: unknown, schema: z.ZodType<T>, espera?: number): Promise<T> =>
  pedir(url, { ...conJson("POST", body), signal: espera ? AbortSignal.timeout(espera) : undefined }, schema);

/** Botón "Actualizar". */
export const useActualizarPackHold = () =>
  useCambio<void, ActualizarResponse>("actualizar", () =>
    mandar(PACK_HOLD_API.actualizar, { forzar: true }, ActualizarResponseSchema)
  );

/** Al abrir la pantalla: el servidor lee el WMS solo si la última lectura quedó vieja. */
export function useActualizarAlAbrir() {
  const qc = useQueryClient();
  const { mutate, isPending, error } = useMutation<ActualizarResponse, Err, void>({
    mutationKey: [...packHoldKeys.todo, "actualizar-al-abrir"],
    mutationFn: () => mandar(PACK_HOLD_API.actualizar, { forzar: false }, ActualizarResponseSchema),
    retry: false,
    onSuccess: (r) => {
      if (r.leido) void qc.invalidateQueries({ queryKey: packHoldKeys.todo });
    },
  });
  useEffect(() => mutate(), [mutate]);
  return { actualizando: isPending, error };
}

/** A qué guía pertenece un contenedor. No registra nada. */
export const useBuscarContenedor = () =>
  useMutation<Resultado, Err, string>({
    mutationKey: [...packHoldKeys.todo, "contenedor"],
    mutationFn: (contenedor) => mandar(PACK_HOLD_API.contenedor, { contenedor }, ResultadoSchema, ESPERA_LECTURA_MS),
    retry: false,
    networkMode: "always",
  });

export const useUbicar = () =>
  useCambio<{ contenedor: string; posicion: string }, Resultado>("ubicar", (v) =>
    mandar(PACK_HOLD_API.ubicar, v, ResultadoSchema, ESPERA_LECTURA_MS)
  );

export const useLiberar = () =>
  useCambio<string, Resultado>("liberar", (posicion) => mandar(PACK_HOLD_API.liberar, { posicion }, ResultadoSchema));

export const useRecoger = () =>
  useCambio<{ planId: number; contenedor: string; posicion: string }, Resultado>("recoger", ({ planId, ...v }) =>
    mandar(PACK_HOLD_API.recoger(planId), v, ResultadoSchema, ESPERA_LECTURA_MS)
  );

export const useCrearPlan = () =>
  useCambio<number[], CrearPlanResponse>("crear-plan", (cabIds) =>
    mandar(PACK_HOLD_API.planes, { cabIds }, CrearPlanResponseSchema)
  );

export const useCancelarPlan = () =>
  useCambio<number, { ok: true }>("cancelar-plan", (id) => mandar(PACK_HOLD_API.cancelar(id), {}, OkSchema));

export const useCambiarZona = () =>
  useCambio<{ zona: string; habilitada: boolean }, { ok: true }>("zona", (v) =>
    pedir(PACK_HOLD_API.zonas, conJson("PUT", v), OkSchema)
  );

export const useImportarLayout = () =>
  useCambio<FilaLayout[], LayoutResponse>("layout", (filas) => mandar(PACK_HOLD_API.layout, { filas }, LayoutResponseSchema));
