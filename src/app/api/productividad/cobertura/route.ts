import { connection, NextResponse } from "next/server";

import { marcasConPermiso } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import { leerRpcPaginada } from "@/lib/datos/rpc";
import { CoberturaRowSchema } from "@/lib/productividad/mapear";
import type { AuthError, Permiso } from "@/schemas/auth/permisos";
import {
  CoberturaResponseSchema,
  type CoberturaResponse,
} from "@/schemas/productividad/productividad";

const PERMISO: Permiso = "productividad.ver";

function errorAuth(error: AuthError["error"]): Response {
  return NextResponse.json<AuthError>(
    { error, permiso: PERMISO },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * GET /api/productividad/cobertura[?marca=<uuid|todas>] → `CoberturaResponse`:
 * una fila por marca × mes de `productividad_cobertura(p_marcas)` (RLS: marcas del usuario).
 * Permiso `productividad.ver`. Sin `marca` o "todas" = todas las marcas con el permiso;
 * una marca fuera de las permitidas → 403 MARCA_NO_PERMITIDA.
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
    const filas = await leerRpcPaginada(
      supabase,
      "productividad_cobertura",
      { p_marcas: marcaIds },
      CoberturaRowSchema,
    );
    const cuerpo: CoberturaResponse = { filas };
    return responderValidadoEn("productividad", "GET cobertura", CoberturaResponseSchema, cuerpo);
  } catch (err) {
    console.error("[productividad] GET cobertura:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});
