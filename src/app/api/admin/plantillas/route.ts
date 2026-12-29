import { connection } from "next/server";

import { errorInterno, leerBody, responderValidado } from "@/lib/admin/http";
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
  PlantillaPermisosSchema,
  PlantillasPermisosResponseSchema,
} from "@/schemas/admin/admin";

/** GET /api/admin/plantillas — todas, por nombre. */
export const GET = conAdmin(async (_req, { supabase }) => {
  await connection();
  try {
    const { data, error } = await supabase
      .from("plantillas_permisos")
      .select(COLUMNAS_PLANTILLA)
      .order("nombre", { ascending: true })
      .overrideTypes<PlantillaRow[], { merge: false }>();
    if (error) throw error;
    return responderValidado(PlantillasPermisosResponseSchema, (data ?? []).map(mapearPlantilla));
  } catch (err) {
    return errorInterno("GET /api/admin/plantillas", err);
  }
});

/** POST /api/admin/plantillas — 201 con la plantilla; nombre repetido → 409 YA_EXISTE. */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const body = await leerBody(req, GuardarPlantillaInputSchema);
  if (!body.ok) return body.respuesta;
  try {
    const { data, error } = await supabase
      .from("plantillas_permisos")
      .insert(filaDePlantilla(body.data))
      .select(COLUMNAS_PLANTILLA)
      .single<PlantillaRow>();
    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) {
        return respuestaAdminError("YA_EXISTE", MENSAJE_PLANTILLA_DUPLICADA, 409);
      }
      throw error;
    }
    return responderValidado(PlantillaPermisosSchema, mapearPlantilla(data), 201);
  } catch (err) {
    return errorInterno("POST /api/admin/plantillas", err);
  }
});
