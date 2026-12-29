"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { conJson, InterlocalesApiError, pedir, reintentar } from "@/hooks/queries/useInterlocales";
import {
  AbiertosResponseSchema,
  CONTROL_API,
  controlKeys,
  ControlSchema,
  FinalizarControlResponseSchema,
  LecturasResponseSchema,
  type AbiertosResponse,
  type Control,
  type FinalizarControlResponse,
  type Lectura,
  type LecturasResponse,
} from "@/schemas/expedicion/controlBultos";

/** Con mala señal un pedido puede quedar colgado y trabar la cola: se corta y se reintenta. */
const ESPERA_ENVIO_MS = 20_000;
/** Empezar puede leer varias guías del WMS. */
const ESPERA_INICIO_MS = 120_000;

/* ---------------- Pedidos ---------------- */

const enviar = <T>(url: string, body: unknown, schema: z.ZodType<T>, esperaMs: number): Promise<T> =>
  pedir(url, { ...conJson("POST", body), signal: AbortSignal.timeout(esperaMs) }, schema);

export const mandarLecturas = (controlId: number, lecturas: readonly Lectura[]): Promise<LecturasResponse> =>
  enviar(CONTROL_API.lecturas(controlId), { lecturas }, LecturasResponseSchema, ESPERA_ENVIO_MS);

export const mandarFinalizar = (
  controlId: number,
  lecturas: readonly Lectura[],
  aceptarFaltante: boolean
): Promise<FinalizarControlResponse> =>
  enviar(
    CONTROL_API.finalizar(controlId),
    { lecturas, aceptarFaltante },
    FinalizarControlResponseSchema,
    ESPERA_ENVIO_MS
  );

/** El servidor rechazó el pedido: mandarlo de nuevo igual no sirve. */
export const esRechazo = (e: unknown): e is InterlocalesApiError =>
  e instanceof InterlocalesApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;

/* ---------------- Hooks ---------------- */

// networkMode "always": por defecto TanStack deja en pausa lo pedido sin conexión y la pantalla quedaría cargando.

/** Controles que empezó el usuario y no terminó. Cambian con cada lectura: se piden siempre al entrar. */
export function useAbiertos() {
  return useQuery<AbiertosResponse, InterlocalesApiError>({
    queryKey: controlKeys.abiertos,
    queryFn: ({ signal }) => pedir(CONTROL_API.base, { method: "GET", signal }, AbiertosResponseSchema),
    staleTime: 0,
    retry: reintentar,
    networkMode: "always",
  });
}

export function useRefrescarAbiertos() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: controlKeys.abiertos });
}

/** Empieza o retoma el control de una hoja. */
export function useIniciarControl() {
  return useMutation<Control, InterlocalesApiError, number>({
    mutationKey: [...controlKeys.todo, "iniciar"],
    mutationFn: (hoja) => enviar(CONTROL_API.base, { hoja }, ControlSchema, ESPERA_INICIO_MS),
    retry: false,
    networkMode: "always",
  });
}

/** `finalizar` manda antes las lecturas pendientes (ver EnvioLecturas). La variable es `aceptarFaltante`. */
export function useFinalizarControl(finalizar: (aceptarFaltante: boolean) => Promise<FinalizarControlResponse>) {
  const qc = useQueryClient();
  return useMutation<FinalizarControlResponse, InterlocalesApiError, boolean>({
    mutationKey: [...controlKeys.todo, "finalizar"],
    mutationFn: finalizar,
    retry: false,
    networkMode: "always",
    // Todo: el histórico de escaneos también cambia.
    onSuccess: () => void qc.invalidateQueries({ queryKey: controlKeys.todo }),
  });
}
