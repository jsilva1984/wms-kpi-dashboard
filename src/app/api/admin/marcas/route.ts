import { connection } from "next/server";

import { errorInterno, leerBody, responderValidado } from "@/lib/admin/http";
import {
  COLUMNAS_MARCA_ADMIN,
  MENSAJE_MARCA_DUPLICADA,
  PG_UNIQUE_VIOLATION,
  mapearMarcaAdmin,
  type MarcaAdminRow,
} from "@/lib/admin/marcas";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import {
  CrearMarcaInputSchema,
  MarcaAdminSchema,
  MarcasAdminResponseSchema,
} from "@/schemas/admin/admin";

/**
 * GET /api/admin/marcas
 * Todas las marcas, incluidas las inactivas (orden: tipo, nombre).
 */
export const GET = conAdmin(async (_req, { supabase }) => {
  await connection();
  try {
    const { data, error } = await supabase
      .from("marcas")
      .select(COLUMNAS_MARCA_ADMIN)
      .order("tipo", { ascending: true })
      .order("nombre", { ascending: true })
      .overrideTypes<MarcaAdminRow[], { merge: false }>();
    if (error) throw error;

    return responderValidado(MarcasAdminResponseSchema, (data ?? []).map(mapearMarcaAdmin));
  } catch (err) {
    return errorInterno("GET /api/admin/marcas", err);
  }
});

/**
 * POST /api/admin/marcas — `CrearMarcaInputSchema` (siempre tipo 'seller').
 * 201 con `MarcaAdmin`; nombre_wms / wms_seller_id duplicado → 409 YA_EXISTE.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();

  const body = await leerBody(req, CrearMarcaInputSchema);
  if (!body.ok) return body.respuesta;
  const { nombre, nombreWms, wmsSellerId, color } = body.data;

  try {
    const { data, error } = await supabase
      .from("marcas")
      .insert({
        nombre,
        nombre_wms: nombreWms,
        wms_seller_id: wmsSellerId,
        color,
        tipo: "seller",
      })
      .select(COLUMNAS_MARCA_ADMIN)
      .single<MarcaAdminRow>();

    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) {
        return respuestaAdminError("YA_EXISTE", MENSAJE_MARCA_DUPLICADA, 409);
      }
      throw error;
    }

    return responderValidado(MarcaAdminSchema, mapearMarcaAdmin(data), 201);
  } catch (err) {
    return errorInterno("POST /api/admin/marcas", err);
  }
});
