// Solo servidor: helpers de las rutas /api/planificar/* (F3).

import { NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { ErrorGrt } from "@/lib/planificacion/grtServidor";
import { WmsError } from "@/lib/wms/cliente";
import type { Sesion } from "@/schemas/auth/permisos";
import type { ErrorGrt as CuerpoErrorGrt } from "@/schemas/planificacion/grt";
import type { TipoOleada } from "@/schemas/planificacion/statusOleadas";

const SIN_CACHE = { "Cache-Control": "no-store" };

export const puedeArmarGrt = (s: Sesion) => puede(s, "noecom.planificar");
export const puedeEjecutarGrt = (s: Sesion) => puede(s, "noecom.planificar_ejecutar");
export const puedeVerGrt = (s: Sesion) => puedeArmarGrt(s) || puedeEjecutarGrt(s);

/** Olas Ecom: `ecom.planificar` ve la propuesta y las corridas; `ecom.planificar_ejecutar` crea, ejecuta y cancela. */
export const puedeEjecutarOlasEcom = (s: Sesion) => puede(s, "ecom.planificar_ejecutar");
export const puedeVerOlasEcom = (s: Sesion) => puede(s, "ecom.planificar") || puedeEjecutarOlasEcom(s);

/** Status de oleadas: tipos de ola que el usuario puede ver (vacío = sin permiso). */
export function tiposOleadaVisibles(s: Sesion): TipoOleada[] {
  const tipos: TipoOleada[] = [];
  if (puedeVerGrt(s)) tipos.push("noecom");
  if (puedeVerOlasEcom(s)) tipos.push("ecom");
  return tipos;
}

export function responder(error: CuerpoErrorGrt["error"], mensaje: string, status: number): Response {
  return NextResponse.json<CuerpoErrorGrt>({ error, mensaje }, { status, headers: SIN_CACHE });
}

/** Valida la respuesta contra el contrato y la devuelve sin caché. */
export function responderValidado<S extends z.ZodType>(contexto: string, schema: S, cuerpo: z.input<S>): Response {
  const r = schema.safeParse(cuerpo);
  if (!r.success) {
    console.error(`[planificar] ${contexto}: respuesta fuera de contrato`, z.prettifyError(r.error));
    return responder("ERROR", "La respuesta quedó fuera de formato.", 500);
  }
  return NextResponse.json(r.data, { headers: SIN_CACHE });
}

export const sinPermiso = (accion: "ver" | "armar" | "ejecutar") =>
  responder(
    "SIN_PERMISO",
    accion === "ejecutar"
      ? "No tenés permiso para planificar en el WMS."
      : accion === "armar"
        ? "No tenés permiso para armar planes."
        : "No tenés permiso para ver Planificar pedidos.",
    403,
  );

export const sinPermisoOlasEcom = (accion: "ver" | "ejecutar") =>
  responder(
    "SIN_PERMISO",
    accion === "ejecutar" ? "No tenés permiso para planificar olas Ecom en el WMS." : "No tenés permiso para ver Olas Ecom.",
    403,
  );

/** Cuerpo JSON validado o respuesta 400 con el primer error. */
export async function leerCuerpo<S extends z.ZodType>(req: Request, schema: S): Promise<{ ok: true; valor: z.output<S> } | { ok: false; respuesta: Response }> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return { ok: false, respuesta: responder("INVALIDO", "El pedido no es JSON válido.", 400) };
  }
  const r = schema.safeParse(json);
  if (!r.success) return { ok: false, respuesta: responder("INVALIDO", r.error.issues[0]?.message ?? "Pedido inválido.", 400) };
  return { ok: true, valor: r.data };
}

/** id numérico de la ruta o null. */
export function idDe(valor: string): number | null {
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Errores propios, del WMS (502) y de las RPC. */
export function responderError(contexto: string, err: unknown): Response {
  if (err instanceof ErrorGrt) {
    const status = err.codigo === "CONFLICTO" ? 409 : err.codigo === "NO_ENCONTRADO" ? 404 : 400;
    return responder(err.codigo, err.message, status);
  }
  if (err instanceof WmsError) {
    console.error(`[planificar] ${contexto}: ${err.codigo} ${err.message}`);
    return responder(err.codigo === "SIN_DATOS" ? "WMS_ERROR" : err.codigo, err.message, 502);
  }
  if (err instanceof ErrorSupabase) {
    const detalle = err.details?.trim() || undefined;
    if (err.menciona("SIN_PERMISO")) return responder("SIN_PERMISO", detalle ?? "No tenés permiso para esta acción.", 403);
    if (err.menciona("CONFLICTO")) return responder("CONFLICTO", detalle ?? "Hubo un conflicto: actualizá la pantalla.", 409);
    if (err.menciona("NO_ENCONTRADO")) return responder("NO_ENCONTRADO", detalle ?? "No existe.", 404);
    if (err.menciona("DATOS_INVALIDOS")) return responder("INVALIDO", detalle ?? "Datos inválidos.", 400);
  }
  console.error(`[planificar] ${contexto}:`, err);
  return responder("ERROR", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
}
