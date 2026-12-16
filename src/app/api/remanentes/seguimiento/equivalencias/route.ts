import { connection } from "next/server";
import { z } from "zod";

import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { normalizarLocal } from "@/lib/seguimiento/estados";
import { permisosDe, puedeVerSeg, responder, responderErrorSeg } from "@/lib/seguimiento/rutas";
import { leerVista } from "@/lib/seguimiento/servidor";
import { AsociarLocalBodySchema, CandidatosResponseSchema, SeguimientoResponseSchema } from "@/schemas/seguimiento/seguimiento";

const CandidatoRow = z.object({ codigo: z.string(), nombre: z.string(), origen: z.enum(["maestro", "pre_despacho"]) });

/** GET ?q=texto → candidatos para asociar un local (maestro de clientes y Pre despacho). */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerSeg(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver el Seguimiento de Remanentes.", 403);
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  try {
    const filas = z.array(CandidatoRow).parse(await llamarRpc(supabase, "seguimiento_candidatos", { p_q: q }));
    return responderValidadoEn("seguimiento", "GET candidatos", CandidatosResponseSchema, { candidatos: filas });
  } catch (err) {
    return responderErrorSeg("GET candidatos", err);
  }
});

/**
 * POST `AsociarLocalBody` → guarda la equivalencia ENVIAR A → cliente (vale para todas las importaciones) y responde
 * la vista de `importacion` (o la última). Los estados "A otro local" se recalculan con "Actualizar estados".
 */
export const POST = conPermiso("remanentes.seguimiento_importar", async (req, { sesion, supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, AsociarLocalBodySchema);
  if (!leido.ok) return leido.respuesta;
  const { enviarA, clienteCodigo, importacion } = leido.datos;
  const norm = normalizarLocal(enviarA);
  if (!norm) return responder("DATOS_INVALIDOS", "Local inválido.", 400);
  try {
    await llamarRpc(supabase, "seguimiento_asociar", { p_norm: norm, p_enviar_a: enviarA, p_codigo: clienteCodigo });
    return responderValidadoEn("seguimiento", "POST asociar", SeguimientoResponseSchema, await leerVista(supabase, importacion ?? null, permisosDe(sesion)));
  } catch (err) {
    return responderErrorSeg("POST asociar", err);
  }
});
