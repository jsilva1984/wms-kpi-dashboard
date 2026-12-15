"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { datosModuloKey, IngestaApiError } from "@/hooks/queries/useIngesta";
import {
  EjecucionSchema,
  IngestaErrorSchema,
  ingestaKeys,
  type Ejecucion,
  type ModuloIngesta,
} from "@/schemas/ingesta/ingesta";

/** Misma key que `useActualizarWms`: cuelga de ["ingesta", modulo] → `useEstadoIngesta` hace polling. */
const actualizarMutationKey = (m: ModuloIngesta) => ["ingesta", m, "actualizar"] as const;

async function errorDeIngesta(res: Response): Promise<IngestaApiError> {
  const json: unknown = await res.json().catch(() => null);
  const parsed = IngestaErrorSchema.safeParse(json);
  if (parsed.success) {
    return new IngestaApiError(
      parsed.data.mensaje,
      parsed.data.error,
      res.status,
      parsed.data.reintentarEnSeg
    );
  }
  return new IngestaApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function postActualizar(endpoint: string): Promise<Ejecucion> {
  let res: Response;
  try {
    res = await fetch(endpoint, { method: "POST", cache: "no-store" });
  } catch {
    throw new IngestaApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeIngesta(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = EjecucionSchema.safeParse(json);
  if (!parsed.success) {
    throw new IngestaApiError(
      "La respuesta del servidor no tiene el formato esperado.",
      null,
      res.status
    );
  }
  if (parsed.data.estado === "error") {
    throw new IngestaApiError(
      parsed.data.error ?? "La actualización terminó con error.",
      null,
      res.status
    );
  }
  return parsed.data;
}

/**
 * "Actualizar desde WMS" de un solo botón (sin rango): POST sin body a `endpoint`, que
 * responde la `Ejecucion` final o un `IngestaError`. Al terminar invalida el estado de la
 * ingesta y todo lo que cuelga de ["datos", modulo, …].
 */
export function useActualizarSimple(modulo: ModuloIngesta, endpoint: string) {
  const qc = useQueryClient();
  return useMutation<Ejecucion, IngestaApiError, void>({
    mutationKey: actualizarMutationKey(modulo),
    mutationFn: () => postActualizar(endpoint),
    onMutate: () => {
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ingestaKeys.estado(modulo) });
      }, 500);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ingestaKeys.estado(modulo) });
      void qc.invalidateQueries({ queryKey: datosModuloKey(modulo) });
    },
  });
}
