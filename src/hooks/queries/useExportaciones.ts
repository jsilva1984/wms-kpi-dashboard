"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  ClientesExportacionRespuestaSchema,
  EXPORTACIONES_API,
  exportacionesQueryKeys,
  GuardarClienteRespuestaSchema,
  type ClienteExportacion,
  type ClientesExportacionRespuesta,
  type GuardarClienteBody,
} from "@/schemas/exportaciones/exportaciones";

/** Los clientes solo cambian al guardarlos desde Exportaciones → Clientes (que actualiza la caché). */
const STALE_CLIENTES = 5 * 60_000;

/* ---------------- Errores ---------------- */

/** Error de /api/exportaciones/*. Extiende NoEcomApiError para reusar `ErrorCarga` y `sinAcceso`. */
export class ExportacionesApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "ExportacionesApiError";
  }
}

const ErrorDatosSchema = z.object({ error: z.string(), mensaje: z.string().optional() });

/** Convierte una respuesta no-OK (`AuthError` o `{ error, mensaje }`) en ExportacionesApiError. */
export async function errorDeExportaciones(res: Response): Promise<ExportacionesApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : null;
    return new ExportacionesApiError(
      res.status === 401
        ? "Tu sesión venció. Volvé a iniciar sesión."
        : auth.success && auth.data.permiso === "exportaciones.clientes"
          ? "No tenés permiso para editar los clientes de Exportaciones."
          : "No tenés permiso para usar Exportaciones.",
      codigo,
      res.status,
    );
  }
  const datos = ErrorDatosSchema.safeParse(json);
  if (datos.success) {
    return new ExportacionesApiError(datos.data.mensaje ?? `El servidor respondió ${res.status}.`, datos.data.error, res.status);
  }
  return new ExportacionesApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

const formatoInesperado = (status: number) =>
  new ExportacionesApiError("La respuesta del servidor no tiene el formato esperado.", null, status);

async function pedir(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ExportacionesApiError("No se pudo conectar con el servidor.", null, 0);
  }
}

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- Clientes ---------------- */

async function fetchClientes(signal: AbortSignal): Promise<ClientesExportacionRespuesta> {
  const res = await pedir(EXPORTACIONES_API.clientes, { method: "GET", signal });
  if (!res.ok) throw await errorDeExportaciones(res);
  const json: unknown = await res.json().catch(() => null);
  const parsed = ClientesExportacionRespuestaSchema.safeParse(json);
  if (!parsed.success) throw formatoInesperado(res.status);
  return parsed.data;
}

/** Cliente de cada país (siempre una entrada por país; un país sin datos viene con campos vacíos). */
export function useClientesExportacion() {
  return useQuery<ClientesExportacionRespuesta, ExportacionesApiError>({
    queryKey: exportacionesQueryKeys.clientes,
    queryFn: ({ signal }) => fetchClientes(signal),
    staleTime: STALE_CLIENTES,
    retry: reintentar,
  });
}

/** PUT del cliente de un país (permiso exportaciones.clientes). En éxito reemplaza ese país en la caché. */
export function useGuardarClienteExportacion() {
  const qc = useQueryClient();
  return useMutation<ClienteExportacion, ExportacionesApiError, GuardarClienteBody>({
    mutationKey: [...exportacionesQueryKeys.clientes, "guardar"],
    mutationFn: async (body) => {
      const res = await pedir(EXPORTACIONES_API.clientes, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await errorDeExportaciones(res);
      const json: unknown = await res.json().catch(() => null);
      const parsed = GuardarClienteRespuestaSchema.safeParse(json);
      if (!parsed.success) throw formatoInesperado(res.status);
      return parsed.data.cliente;
    },
    onSuccess: (cliente) => {
      qc.setQueryData<ClientesExportacionRespuesta>(exportacionesQueryKeys.clientes, (prev) =>
        prev ? { clientes: prev.clientes.map((c) => (c.pais === cliente.pais ? cliente : c)) } : prev,
      );
      void qc.invalidateQueries({ queryKey: exportacionesQueryKeys.clientes });
    },
  });
}
