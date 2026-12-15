import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import { responder, responderErrorRpc, tieneAlgunoRem } from "@/lib/remanentes/rutas";
import {
  AgregarManualesBodySchema,
  AgregarManualesResponseSchema,
  ManualesResponseSchema,
} from "@/schemas/remanentes/remanentes";

const FilaSchema = z.object({
  id: z.coerce.number().int(),
  archivo: z.string(),
  nota: z.string().nullable(),
  created_at: z.string(),
  con_datos: z.boolean(),
});

/** GET → `ManualesResponse` (algún permiso del módulo). */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!tieneAlgunoRem(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver Status Remanentes.", 403);
  try {
    const filas = z.array(FilaSchema).parse(await llamarRpc(supabase, "remanentes_manuales", {}));
    return responderValidadoEn("remanentes", "GET manuales", ManualesResponseSchema, {
      archivos: filas.map((f) => ({
        id: f.id,
        archivo: f.archivo,
        nota: f.nota,
        creadoEn: new Date(f.created_at).toISOString(),
        conDatos: f.con_datos,
      })),
      puedeEditar: puede(sesion, "remanentes.datos"),
    });
  } catch (err) {
    return responderErrorRpc("GET manuales", err);
  }
});

/** POST `AgregarManualesBody` → `{ agregados }`. */
export const POST = conPermiso("remanentes.datos", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, AgregarManualesBodySchema);
  if (!leido.ok) return leido.respuesta;
  const archivos = [...new Set(leido.datos.archivos.map((a) => a.trim().replace(/\s+/g, " ")).filter((a) => a !== ""))];
  if (archivos.length === 0) return responder("DATOS_INVALIDOS", "Pegá al menos un nombre de archivo.", 400);
  try {
    const n = await llamarRpc(supabase, "remanentes_agregar_manuales", { p_archivos: archivos, p_nota: leido.datos.nota ?? null });
    return responderValidadoEn("remanentes", "POST manuales", AgregarManualesResponseSchema, { agregados: z.number().int().parse(n) });
  } catch (err) {
    return responderErrorRpc("POST manuales", err);
  }
});

/** DELETE ?id=… → `{ ok: true }` (los datos ya leídos no se borran). */
export const DELETE = conPermiso("remanentes.datos", async (req, { supabase }) => {
  await connection();
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return responder("DATOS_INVALIDOS", "id inválido.", 400);
  try {
    await llamarRpc(supabase, "remanentes_quitar_manual", { p_id: id });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return responderErrorRpc("DELETE manuales", err);
  }
});
