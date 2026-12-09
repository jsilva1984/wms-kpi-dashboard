import { connection } from "next/server";

import { errorInterno, esUuid, idInvalido, leerBody, responderValidado } from "@/lib/admin/http";
import {
  COLUMNAS_MARCA_ADMIN,
  MENSAJE_MARCA_DUPLICADA,
  PG_UNIQUE_VIOLATION,
  mapearMarcaAdmin,
  type MarcaAdminRow,
} from "@/lib/admin/marcas";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { ActualizarMarcaInputSchema, MarcaAdminSchema } from "@/schemas/admin/admin";

const MENSAJE_NO_ENCONTRADA = "No existe una marca con ese id.";

/** Campos editables en marcas reservadas ('sin_marca' / 'sin_seller'). */
const CAMPOS_RESERVADA = new Set(["nombre", "color"]);

/**
 * PATCH /api/admin/marcas/[id] — `ActualizarMarcaInputSchema`.
 * Solo actualiza los campos presentes. Las marcas no se borran: se desactivan.
 * En marcas 'sin_marca' / 'sin_seller' solo se puede cambiar `nombre` y `color`.
 */
export const PATCH = conAdmin<{ id: string }>(async (req, { supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();

  const body = await leerBody(req, ActualizarMarcaInputSchema);
  if (!body.ok) return body.respuesta;
  const input = body.data;

  try {
    const actual = await supabase
      .from("marcas")
      .select(COLUMNAS_MARCA_ADMIN)
      .eq("id", id)
      .maybeSingle<MarcaAdminRow>();
    if (actual.error) throw actual.error;
    if (!actual.data) return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADA, 404);

    // Solo los campos presentes (undefined = no tocar; null = borrar valor).
    const cambios: Record<string, string | number | boolean | null> = {};
    if (input.nombre !== undefined) cambios.nombre = input.nombre;
    if (input.nombreWms !== undefined) cambios.nombre_wms = input.nombreWms;
    if (input.wmsSellerId !== undefined) cambios.wms_seller_id = input.wmsSellerId;
    if (input.color !== undefined) cambios.color = input.color;
    if (input.activa !== undefined) cambios.activa = input.activa;

    if (actual.data.tipo !== "seller") {
      const prohibidos = Object.keys(cambios).filter((campo) => !CAMPOS_RESERVADA.has(campo));
      if (prohibidos.length > 0) {
        return respuestaAdminError(
          "DATOS_INVALIDOS",
          "En las marcas reservadas solo se puede cambiar el nombre y el color.",
          400,
        );
      }
    }

    // Nada que actualizar: devolver la marca tal cual.
    if (Object.keys(cambios).length === 0) {
      return responderValidado(MarcaAdminSchema, mapearMarcaAdmin(actual.data));
    }

    const { data, error } = await supabase
      .from("marcas")
      .update(cambios)
      .eq("id", id)
      .select(COLUMNAS_MARCA_ADMIN)
      .maybeSingle<MarcaAdminRow>();

    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) {
        return respuestaAdminError("YA_EXISTE", MENSAJE_MARCA_DUPLICADA, 409);
      }
      throw error;
    }
    if (!data) return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADA, 404);

    return responderValidado(MarcaAdminSchema, mapearMarcaAdmin(data));
  } catch (err) {
    return errorInterno("PATCH /api/admin/marcas/[id]", err);
  }
});
