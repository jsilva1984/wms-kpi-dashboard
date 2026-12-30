"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { conJson, InterlocalesApiError, pedir, reintentar } from "@/hooks/queries/useInterlocales";
import { ETIQUETA_TIPO, partirEnTandas, type Tanda } from "@/lib/expedicion/traspaso";
import {
  EstadoTraspasoSchema,
  ImportarTraspasoResponseSchema,
  TRASPASO_API,
  traspasoKey,
  type ArchivoTraspaso,
  type EstadoTraspaso,
  type PasoTraspasoBody,
} from "@/schemas/expedicion/traspaso";
import { packHoldKeys } from "@/schemas/pack-hold/packHold";
import {
  CantidadesPackHoldSchema,
  TRASPASO_PACK_HOLD_API,
  type ArchivoPackHold,
  type CantidadesPackHold,
} from "@/schemas/pack-hold/traspaso";

const mandarPaso = <T>(body: PasoTraspasoBody, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> =>
  pedir(TRASPASO_API, { ...conJson("POST", body), signal }, schema);

export function useEstadoTraspaso() {
  return useQuery<EstadoTraspaso, InterlocalesApiError>({
    queryKey: traspasoKey,
    queryFn: ({ signal }) => pedir(TRASPASO_API, { method: "GET", signal }, EstadoTraspasoSchema),
    staleTime: 0,
    retry: reintentar,
  });
}

export interface AvanceTraspaso {
  /** Tanda en curso; null mientras se borra lo importado antes. */
  tanda: Pick<Tanda, "tipo" | "numero" | "de"> | null;
  hechas: number;
  total: number;
}

/** Importa el archivo entero: iniciar y las tandas de a una. Se corta en la primera que falla o al salir de la pantalla. */
export function useImportarTraspaso() {
  const qc = useQueryClient();
  const control = useRef<AbortController | null>(null);
  const [avance, setAvance] = useState<AvanceTraspaso | null>(null);

  useEffect(() => () => control.current?.abort(), []);

  const { mutate, isPending, isSuccess, error, reset } = useMutation<
    void,
    Error,
    { archivo: ArchivoTraspaso; signal: AbortSignal }
  >({
    mutationKey: [...traspasoKey, "importar"],
    mutationFn: async ({ archivo, signal }) => {
      const tandas = partirEnTandas(archivo.filas);
      const total = tandas.length;
      setAvance({ tanda: null, hechas: 0, total });
      // Desde acá el estado anterior no vale más: así no se puede cerrar con cantidades viejas.
      qc.setQueryData<EstadoTraspaso>(traspasoKey, await mandarPaso({ paso: "iniciar" }, EstadoTraspasoSchema, signal));
      for (const [hechas, tanda] of tandas.entries()) {
        signal.throwIfAborted();
        const { tipo, numero, de, filas } = tanda;
        setAvance({ tanda: { tipo, numero, de }, hechas, total });
        try {
          await mandarPaso({ paso: "importar", tipo, filas }, ImportarTraspasoResponseSchema, signal);
        } catch (e) {
          const motivo = e instanceof Error ? e.message : "Error desconocido.";
          throw new Error(`${ETIQUETA_TIPO[tipo]}, tanda ${numero} de ${de}: ${motivo}`, { cause: e });
        }
      }
      setAvance({ tanda: null, hechas: total, total });
    },
    retry: false,
    networkMode: "always",
    // Se espera la lectura: sigue "importando" hasta tener las cantidades nuevas.
    onSettled: () => qc.invalidateQueries({ queryKey: traspasoKey }),
  });

  const importar = (archivo: ArchivoTraspaso) => {
    // El ref frena el doble clic antes de que se deshabilite el botón.
    if (control.current) return;
    const nuevo = new AbortController();
    control.current = nuevo;
    mutate(
      { archivo, signal: nuevo.signal },
      {
        onSettled: () => {
          control.current = null;
        },
      }
    );
  };

  return { importar, avance, importando: isPending, terminado: isSuccess, error, limpiar: reset };
}

/** Pack and Hold va en un solo envío. */
export function useTraspasoPackHold() {
  const qc = useQueryClient();
  return useMutation<CantidadesPackHold, InterlocalesApiError, ArchivoPackHold>({
    mutationKey: ["admin", "traspaso-pack-hold"],
    mutationFn: ({ datos }) => pedir(TRASPASO_PACK_HOLD_API, conJson("POST", datos), CantidadesPackHoldSchema),
    retry: false,
    networkMode: "always",
    onSettled: () => qc.invalidateQueries({ queryKey: packHoldKeys.todo }),
  });
}

/** La variable es el último movimiento del Panel. */
export function useCerrarTraspaso() {
  const qc = useQueryClient();
  return useMutation<EstadoTraspaso, InterlocalesApiError, number>({
    mutationKey: [...traspasoKey, "cerrar"],
    mutationFn: (ultimoMovimiento) => mandarPaso({ paso: "cerrar", ultimoMovimiento }, EstadoTraspasoSchema),
    retry: false,
    onSuccess: (estado) => qc.setQueryData<EstadoTraspaso>(traspasoKey, estado),
    onError: () => void qc.invalidateQueries({ queryKey: traspasoKey }),
  });
}
