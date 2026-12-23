"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useMarca } from "@/components/auth/MarcaProvider";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  CICLO_API,
  cicloKeys,
  CicloResponseSchema,
  DetalleCicloSchema,
  type CicloResponse,
  type DetalleCiclo,
  type DiasPeriodo,
} from "@/schemas/ciclo/ciclo";

/** Los datos solo cambian al "Actualizar", que invalida ["datos","ciclo"]. */
const STALE_DATOS = 5 * 60_000;

/** Error de lectura (/api/ciclo*). Extiende NoEcomApiError para reusar `ErrorCarga`. */
export class CicloApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "CicloApiError";
  }
}

const ErrorInternoSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

async function errorDeLectura(res: Response): Promise<CicloApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new CicloApiError(
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : codigo === "MARCA_NO_PERMITIDA"
          ? "No tenés acceso a la marca seleccionada en Ciclo del pedido."
          : "No tenés permiso para ver Ciclo del pedido.",
      codigo,
      res.status
    );
  }
  const interno = ErrorInternoSchema.safeParse(json);
  return new CicloApiError(
    (interno.success ? interno.data.mensaje : undefined) ?? `El servidor respondió ${res.status}.`,
    interno.success ? interno.data.error : null,
    res.status
  );
}

async function cicloFetch<S extends z.ZodType>(
  url: string,
  schema: S,
  signal: AbortSignal
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new CicloApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeLectura(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new CicloApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

/** Los 4xx no se reintentan. */
function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/** Pedidos × tienda ingresados en los últimos `dias`, para la marca del selector global. */
export function useCiclo(dias: DiasPeriodo) {
  const { marcaSeleccionada: marca } = useMarca();
  return useQuery<CicloResponse>({
    queryKey: cicloKeys.lista(dias, marca),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ dias: String(dias) });
      if (marca !== "todas") params.set("marca", marca);
      return cicloFetch(`${CICLO_API.lista}?${params.toString()}`, CicloResponseSchema, signal);
    },
    staleTime: STALE_DATOS,
    retry: reintentar,
    placeholderData: keepPreviousData,
  });
}

/** Línea de tiempo de un pedido × tienda. `null` = diálogo cerrado (no consulta). */
export function useDetalleCiclo(tracking: string | null) {
  return useQuery<DetalleCiclo>({
    queryKey: cicloKeys.detalle(tracking ?? ""),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ tracking: tracking ?? "" });
      return cicloFetch(`${CICLO_API.detalle}?${params.toString()}`, DetalleCicloSchema, signal);
    },
    enabled: tracking !== null,
    staleTime: STALE_DATOS,
    retry: reintentar,
  });
}
