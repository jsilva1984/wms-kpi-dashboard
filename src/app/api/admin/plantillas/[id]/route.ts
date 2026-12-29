import { connection } from "next/server";

import { errorInterno, esUuid, idInvalido, leerBody, responderValidado } from "@/lib/admin/http";
import { PG_UNIQUE_VIOLATION } from "@/lib/admin/marcas";
import {
  COLUMNAS_PLANTILLA,
  MENSAJE_PLANTILLA_DUPLICADA,
  filaDePlantilla,
  mapearPlantilla,
  type PlantillaRow,
} from "@/lib/admin/plantillas";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import {
  GuardarPlantillaInputSchema,
  PlantillaEliminadaSchema,
  PlantillaPermisosSchema,
} from "@/schemas/admin/admin";

const noEncontrada = () => respuestaAdminError("NO_ENCONTRADO", "Esa plantilla ya no existe.", 404);

/** PUT /api/admin/plantillas/[id] — reemplaza la plantilla. No cambia los permisos de ningún usuario. */
export const PUT = conAdmin<{ id: string }>(async (req, { supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();
  const body = await leerBody(req, GuardarPlantillaInputSchema);
  if (!body.ok) return body.respuesta;
  try {
    const { data, error } = await supabase
      .from("plantillas_permisos")
      .update(filaDePlantilla(body.data))
      .eq("id", id)
      .select(COLUMNAS_PLANTILLA)
      .maybeSingle<PlantillaRow>();
    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) {
        return respuestaAdminError("YA_EXISTE", MENSAJE_PLANTILLA_DUPLICADA, 409);
      }
      throw error;
    }
    if (!data) return noEncontrada();
    return responderValidado(PlantillaPermisosSchema, mapearPlantilla(data));
  } catch (err) {
    return errorInterno("PUT /api/admin/plantillas/[id]", err);
  }
});

/** DELETE /api/admin/plantillas/[id] — los usuarios conservan los permisos que ya tienen. */
export const DELETE = conAdmin<{ id: string }>(async (_req, { supabase }, { params }) => {
  await connection();
  const { id } = await params;
  if (!esUuid(id)) return idInvalido();
  try {
    const { data, error } = await supabase
      .from("plantillas_permisos")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) throw error;
    if (!data) return noEncontrada();
    return responderValidado(PlantillaEliminadaSchema, data);
  } catch (err) {
    return errorInterno("DELETE /api/admin/plantillas/[id]", err);
  }
});
