import { connection } from "next/server";
import { z } from "zod";

import { errorInterno, responderValidado } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { AuditoriaResponseSchema } from "@/schemas/admin/admin";

/** Fila cruda de la vista `auditoria_detalle` (snake_case). */
type AuditoriaRow = {
  id: string;
  created_at: string;
  entidad: string;
  accion: string;
  permiso: string | null;
  detalle: Record<string, unknown> | null;
  actor_email: string | null;
  usuario_email: string | null;
  marca_nombre: string | null;
};

const COLUMNAS_AUDITORIA =
  "id, created_at, entidad, accion, permiso, detalle, actor_email, usuario_email, marca_nombre";

/** Query string: `?limite=1..200` (default 100) `&antes=<iso con offset>`. */
const QuerySchema = z.object({
  limite: z.coerce
    .number({ error: "limite debe ser un número." })
    .int({ error: "limite debe ser un entero." })
    .min(1, { error: "limite mínimo: 1." })
    .max(200, { error: "limite máximo: 200." })
    .default(100),
  antes: z.iso
    .datetime({ offset: true, error: "antes debe ser una fecha ISO 8601." })
    .optional(),
});

/**
 * GET /api/admin/auditoria?limite=100&antes=<iso>
 * Entradas en orden descendente (`AuditoriaResponseSchema`). Pide `limite + 1`
 * filas para saber si hay más; `siguienteAntes` = creadoEn de la última entrada.
 */
export const GET = conAdmin(async (req, { supabase }) => {
  await connection();

  const sp = req.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({
    limite: sp.get("limite") ?? undefined,
    // Un "+" sin codificar en la query llega como espacio: se restituye.
    antes: sp.get("antes")?.replaceAll(" ", "+") ?? undefined,
  });
  if (!parsed.success) {
    return respuestaAdminError("DATOS_INVALIDOS", z.prettifyError(parsed.error), 400);
  }
  const { limite, antes } = parsed.data;

  try {
    let consulta = supabase.from("auditoria_detalle").select(COLUMNAS_AUDITORIA);
    if (antes) consulta = consulta.lt("created_at", antes);

    const { data, error } = await consulta
      .order("created_at", { ascending: false })
      .limit(limite + 1)
      .overrideTypes<AuditoriaRow[], { merge: false }>();
    if (error) throw error;

    const filas = data ?? [];
    const hayMas = filas.length > limite;
    const pagina = hayMas ? filas.slice(0, limite) : filas;

    const entradas = pagina.map((f) => ({
      id: f.id,
      creadoEn: f.created_at,
      actorEmail: f.actor_email,
      entidad: f.entidad,
      accion: f.accion,
      usuarioEmail: f.usuario_email,
      marcaNombre: f.marca_nombre,
      permiso: f.permiso,
      detalle: f.detalle ?? {},
    }));

    return responderValidado(AuditoriaResponseSchema, {
      entradas,
      siguienteAntes: hayMas ? (entradas.at(-1)?.creadoEn ?? null) : null,
    });
  } catch (err) {
    return errorInterno("GET /api/admin/auditoria", err);
  }
});
