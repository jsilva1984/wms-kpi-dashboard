import { connection } from "next/server";

import {
  errorInterno,
  errorMenciona,
  esUuid,
  idInvalido,
  leerBody,
  responderValidado,
} from "@/lib/admin/http";
import {
  COLUMNAS_MARCA_ADMIN,
  ERROR_DB_MARCA_SISTEMA,
  MENSAJE_MARCA_DUPLICADA,
  MENSAJE_MARCA_SISTEMA,
  PG_UNIQUE_VIOLATION,
  camposProhibidosMarcaSistema,
  mapearMarcaAdmin,
  type MarcaAdminRow,
} from "@/lib/admin/marcas";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { ActualizarMarcaInputSchema, MarcaAdminSchema } from "@/schemas/admin/admin";

const MENSAJE_NO_ENCONTRADA = "No existe una marca con ese id.";

/**
 * PATCH /api/admin/marcas/[id] — `ActualizarMarcaInputSchema`.
 * Solo actualiza los campos presentes. Las marcas no se borran: se desactivan.
 * En marcas de sistema (tipo distinto de 'seller') solo se acepta `color`; cualquier otro
 * campo en el body → 400 DATOS_INVALIDOS (también si lo rechaza el trigger 'MARCA_SISTEMA').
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

    // Marcas de sistema: solo color (se rechaza aunque el valor no cambie).
    if (actual.data.tipo !== "seller" && camposProhibidosMarcaSistema(input).length > 0) {
      return respuestaAdminError("DATOS_INVALIDOS", MENSAJE_MARCA_SISTEMA, 400);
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
      if (errorMenciona(error, ERROR_DB_MARCA_SISTEMA)) {
        return respuestaAdminError("DATOS_INVALIDOS", MENSAJE_MARCA_SISTEMA, 400);
      }
      throw error;
    }
    if (!data) return respuestaAdminError("NO_ENCONTRADO", MENSAJE_NO_ENCONTRADA, 404);

    return responderValidado(MarcaAdminSchema, mapearMarcaAdmin(data));
  } catch (err) {
    return errorInterno("PATCH /api/admin/marcas/[id]", err);
  }
});
