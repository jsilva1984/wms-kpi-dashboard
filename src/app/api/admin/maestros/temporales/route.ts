import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { z } from "zod";

import { esUuid, idInvalido, leerBody, responderValidado } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { responderConRecalculo, respuestaErrorMaestros } from "@/lib/maestros/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { mensajeActivar, mensajeGuardar } from "@/lib/maestros/temporales";
import {
  leerCabeceraTemporal,
  leerDetalle,
  leerTemporales,
} from "@/lib/maestros/temporalesServidor";
import {
  ActivarTemporalInputSchema,
  GuardarTemporalInputSchema,
  TemporalDetalleResponseSchema,
  TemporalEscrituraResponseSchema,
  TemporalesResponseSchema,
  type TemporalEscrituraResponse,
} from "@/schemas/maestros/temporales";

/** Recalcular derivados puede tardar (miles de pedidos). */
export const maxDuration = 60;

const RUTA = "/api/admin/maestros/temporales";
const IdRpcSchema = z.uuid();

const noEncontrado = () => respuestaAdminError("NO_ENCONTRADO", "El temporal no existe.", 404);

/** Responde la escritura con recálculo de derivados (mismo manejo de errores que el resto de maestros). */
function conRecalculo(
  supabase: SupabaseClient,
  contexto: string,
  id: string | null,
  mensaje: string,
): Promise<Response> {
  return responderConRecalculo(supabase, contexto, TemporalEscrituraResponseSchema, (recalculo) => ({
    id,
    mensaje,
    recalculo,
  }));
}

function sinRecalculo(id: string | null, mensaje: string): Response {
  const cuerpo: TemporalEscrituraResponse = { id, mensaje, recalculo: null };
  return responderValidado(TemporalEscrituraResponseSchema, cuerpo);
}

/**
 * GET /api/admin/maestros/temporales — `TemporalesResponse`.
 * GET /api/admin/maestros/temporales?id=<uuid> — `TemporalDetalleResponse` (404 si no existe).
 */
export const GET = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = `GET ${RUTA}`;
  const id = req.nextUrl.searchParams.get("id");
  if (id !== null && !esUuid(id)) return idInvalido();

  try {
    if (id !== null) {
      const detalle = await leerDetalle(supabase, id);
      if (!detalle) return noEncontrado();
      return responderValidado(TemporalDetalleResponseSchema, detalle);
    }
    return responderValidado(TemporalesResponseSchema, await leerTemporales(supabase));
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }
});

/**
 * POST — `GuardarTemporalInput` → RPC `grupos_temporales_guardar(p)` (crea o reemplaza nombre, hasta y
 * todos los miembros). Recalcula derivados solo si el temporal estaba o quedó vigente.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = `POST ${RUTA}`;
  const body = await leerBody(req, GuardarTemporalInputSchema);
  if (!body.ok) return body.respuesta;

  let id: string;
  let estabaVigente = false;
  try {
    if (body.data.id) {
      const antes = await leerCabeceraTemporal(supabase, body.data.id);
      if (!antes) return noEncontrado();
      estabaVigente = antes.vigente;
    }
    id = IdRpcSchema.parse(await llamarRpc(supabase, "grupos_temporales_guardar", { p: body.data }));
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  // Ya se guardó: si no se puede releer, recalcular igual (es seguro) en vez de fallar.
  let despues: Awaited<ReturnType<typeof leerCabeceraTemporal>> = null;
  try {
    despues = await leerCabeceraTemporal(supabase, id);
  } catch (err) {
    console.error(`[admin] ${contexto} (releer):`, err);
  }

  const datos = { nombre: despues?.nombre ?? body.data.nombre, cambios: despues?.cambios ?? body.data.miembros.length };
  const recalcular = despues === null || despues.vigente || estabaVigente;
  if (!recalcular) return sinRecalculo(id, mensajeGuardar(datos, false));
  return conRecalculo(supabase, contexto, id, mensajeGuardar(datos, despues?.vigente ?? true));
});

/**
 * PATCH — `ActivarTemporalInput` → RPC `grupos_temporales_activar(p_id, p_activo)` (activar uno
 * desactiva el que estuviera activo). Siempre recalcula derivados.
 */
export const PATCH = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = `PATCH ${RUTA}`;
  const body = await leerBody(req, ActivarTemporalInputSchema);
  if (!body.ok) return body.respuesta;
  const { id, activo } = body.data;

  try {
    await llamarRpc(supabase, "grupos_temporales_activar", { p_id: id, p_activo: activo });
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  let mensaje = activo ? "Temporal activado." : "Temporal desactivado.";
  try {
    const t = await leerCabeceraTemporal(supabase, id);
    if (t) mensaje = mensajeActivar({ ...t, activo });
  } catch (err) {
    console.error(`[admin] ${contexto} (releer):`, err);
  }
  return conRecalculo(supabase, contexto, id, mensaje);
});

/**
 * DELETE ?id=<uuid> — RPC `grupos_temporales_eliminar(p_id)`. Solo inactivos (lo valida la RPC con
 * DATOS_INVALIDOS), así que no cambia lo vigente: recalculo null.
 */
export const DELETE = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = `DELETE ${RUTA}`;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!esUuid(id)) return idInvalido();

  try {
    const t = await leerCabeceraTemporal(supabase, id);
    if (!t) return noEncontrado();
    if (t.activo) {
      return respuestaAdminError("DATOS_INVALIDOS", "Desactivá el temporal antes de eliminarlo.", 400);
    }
    await llamarRpc(supabase, "grupos_temporales_eliminar", { p_id: id });
    return sinRecalculo(id, `Temporal «${t.nombre}» eliminado.`);
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }
});
