"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { AuthErrorSchema } from "@/schemas/auth/permisos";
import {
  ActualizarGuiasResponseSchema,
  ErrorGuiasSchema,
  GUIAS_API,
  guiasKeys,
  GuiasResponseSchema,
  ResultadoGuiasResponseSchema,
  type ActualizarGuiasResponse,
  type GuiasResponse,
  type PdfGuiasBody,
  type ResultadoGuiasBody,
  type VistaGuias,
} from "@/schemas/expedicion/guias";

const UN_MINUTO = 60_000;

/* ---------------- Errores ---------------- */

/** Error de /api/expedicion/guias. Extiende NoEcomApiError para reusar `ErrorCarga` y `sinAcceso`. */
export class GuiasApiError extends NoEcomApiError {
  constructor(mensaje: string, codigo: string | null, status: number) {
    super(mensaje, codigo, status);
    this.name = "GuiasApiError";
  }
}

async function errorDeGuias(res: Response): Promise<GuiasApiError> {
  const json: unknown = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    const auth = AuthErrorSchema.safeParse(json);
    const propio = ErrorGuiasSchema.safeParse(json);
    const codigo = auth.success ? auth.data.error : propio.success ? propio.data.error : null;
    return new GuiasApiError(
      res.status === 401 ? "Tu sesión venció. Volvé a iniciar sesión." : "No tenés permiso para esta acción de Expedición.",
      codigo,
      res.status
    );
  }
  const datos = ErrorGuiasSchema.safeParse(json);
  if (datos.success) return new GuiasApiError(datos.data.mensaje, datos.data.error, res.status);
  return new GuiasApiError(`El servidor respondió ${res.status}.`, null, res.status);
}

async function pedir(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new GuiasApiError("No se pudo conectar con el servidor.", null, 0);
  }
  if (!res.ok) throw await errorDeGuias(res);
  return res;
}

async function leer<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  const json: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new GuiasApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function reintentar(intentos: number, error: Error): boolean {
  if (error instanceof NoEcomApiError && error.status >= 400 && error.status < 500) return false;
  return intentos < 2;
}

/* ---------------- GET: lista ---------------- */

/** Guías para imprimir o ya impresas. Se refresca sola cada minuto. */
export function useGuias(vista: VistaGuias) {
  return useQuery<GuiasResponse, GuiasApiError>({
    queryKey: guiasKeys.vista(vista),
    queryFn: async ({ signal }) =>
      leer(await pedir(`${GUIAS_API.base}?vista=${vista}`, { method: "GET", signal }), GuiasResponseSchema),
    staleTime: UN_MINUTO,
    refetchInterval: UN_MINUTO,
    retry: reintentar,
  });
}

/* ---------------- POST: actualizar desde el WMS ---------------- */

export function useActualizarGuias() {
  const qc = useQueryClient();
  return useMutation<ActualizarGuiasResponse, GuiasApiError, void>({
    mutationKey: [...guiasKeys.todo, "actualizar"],
    mutationFn: async () => leer(await pedir(GUIAS_API.actualizar, { method: "POST" }), ActualizarGuiasResponseSchema),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: guiasKeys.todo });
    },
  });
}

/* ---------------- POST: resultado ---------------- */

/** Registra cómo salieron las guías. Sin reintentos automáticos: cada registro correcto suma una impresión. */
export function useResultadoGuias() {
  const qc = useQueryClient();
  return useMutation<{ registradas: number }, GuiasApiError, ResultadoGuiasBody>({
    mutationKey: [...guiasKeys.todo, "resultado"],
    mutationFn: async (body) => leer(await pedir(GUIAS_API.resultado, postJson(body)), ResultadoGuiasResponseSchema),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: guiasKeys.todo });
    },
  });
}

/* ---------------- POST: PDF ---------------- */

/** Documento con las guías pedidas (y sus remitos), en el orden recibido. */
export async function pedirPdfGuias(body: PdfGuiasBody, signal: AbortSignal): Promise<Blob> {
  const res = await pedir(GUIAS_API.pdf, { ...postJson(body), signal });
  const tipo = res.headers.get("content-type") ?? "";
  if (!tipo.toLowerCase().startsWith("application/pdf")) {
    throw new GuiasApiError("El servidor no devolvió un PDF.", null, res.status);
  }
  let blob: Blob;
  try {
    blob = await res.blob();
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new GuiasApiError("Se cortó la descarga del PDF.", null, 0);
  }
  if (blob.size === 0) throw new GuiasApiError("El PDF llegó vacío.", null, res.status);
  return blob;
}
