import { connection, NextResponse } from "next/server";

import { marcasConPermiso } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import type { AuthError, Permiso } from "@/schemas/auth/permisos";
import { DatosProductividadResponseSchema } from "@/schemas/productividad/productividad";

const PERMISO: Permiso = "productividad.ver";

/** ~55.000 filas por año: la RPC tarda unos segundos. */
export const maxDuration = 60;

function errorAuth(error: AuthError["error"]): Response {
  return NextResponse.json<AuthError>(
    { error, permiso: PERMISO },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * GET /api/productividad/datos[?marca=<uuid|todas>] → `DatosProductividadResponse`:
 * todas las filas de productividad_cd de las marcas con `productividad.ver` (o de la marca pedida)
 * en formato compacto, para el motor de cálculo del cliente (RPC `productividad_datos`).
 */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();

  const permitidas = marcasConPermiso(sesion, PERMISO);
  if (permitidas.length === 0) return errorAuth("SIN_PERMISO");

  const marca = req.nextUrl.searchParams.get("marca");
  let marcaIds = permitidas;
  if (marca !== null && marca !== "" && marca !== "todas") {
    if (!permitidas.includes(marca)) return errorAuth("MARCA_NO_PERMITIDA");
    marcaIds = [marca];
  }

  try {
    const { data, error } = await supabase.rpc("productividad_datos", { p_marcas: marcaIds });
    if (error) throw new Error(`productividad_datos: ${error.message}`);
    return responderValidadoEn("productividad", "GET datos", DatosProductividadResponseSchema, data);
  } catch (err) {
    console.error("[productividad] GET datos:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});
