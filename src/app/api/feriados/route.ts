import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import type { Sesion } from "@/schemas/auth/permisos";
import { AgregarFeriadoBodySchema, FeriadosResponseSchema } from "@/schemas/avance/avance";

const puedeEditar = (s: Sesion) => puede(s, "carga_inicial.datos") || puede(s, "remanentes.datos");
const puedeVer = (s: Sesion) =>
  s.esAdmin || s.permisos.some((p) => p.permiso.startsWith("carga_inicial.") || p.permiso.startsWith("remanentes."));

async function leer(supabase: SupabaseClient, editar: boolean) {
  const { data, error } = await supabase.from("feriados").select("fecha, descripcion").order("fecha");
  if (error) throw new ErrorSupabase("leer feriados", error);
  const feriados = z.array(z.object({ fecha: z.string(), descripcion: z.string().nullable() })).parse(data ?? []);
  return { feriados, puedeEditar: editar };
}

/** GET → `FeriadosResponse`. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVer(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver los feriados.", 403);
  try {
    return responderValidadoEn("avance", "GET feriados", FeriadosResponseSchema, await leer(supabase, puedeEditar(sesion)));
  } catch (err) {
    return responderErrorRpc("GET feriados", err);
  }
});

/** POST `AgregarFeriadoBody` → `FeriadosResponse` (carga_inicial.datos o remanentes.datos). */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeEditar(sesion)) return responder("SIN_PERMISO", "No tenés permiso para editar feriados.", 403);
  const leido = await leerCuerpo(req, AgregarFeriadoBodySchema);
  if (!leido.ok) return leido.respuesta;
  try {
    await llamarRpc(supabase, "feriados_guardar", {
      p_fecha: leido.datos.fecha,
      p_descripcion: leido.datos.descripcion ?? null,
      p_agregar: true,
    });
    return responderValidadoEn("avance", "POST feriados", FeriadosResponseSchema, await leer(supabase, true));
  } catch (err) {
    return responderErrorRpc("POST feriados", err);
  }
});

/** DELETE ?fecha=YYYY-MM-DD → `FeriadosResponse`. */
export const DELETE = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeEditar(sesion)) return responder("SIN_PERMISO", "No tenés permiso para editar feriados.", 403);
  const fecha = z.iso.date().safeParse(req.nextUrl.searchParams.get("fecha"));
  if (!fecha.success) return responder("DATOS_INVALIDOS", "Fecha inválida (YYYY-MM-DD).", 400);
  try {
    await llamarRpc(supabase, "feriados_guardar", { p_fecha: fecha.data, p_descripcion: null, p_agregar: false });
    return responderValidadoEn("avance", "DELETE feriados", FeriadosResponseSchema, await leer(supabase, true));
  } catch (err) {
    return responderErrorRpc("DELETE feriados", err);
  }
});
