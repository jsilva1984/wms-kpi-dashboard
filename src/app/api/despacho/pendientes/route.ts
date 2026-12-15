import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { marcasConPermiso } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import type { AuthError } from "@/schemas/auth/permisos";
import {
  OrigenDespachoSchema,
  PendientesDespachoResponseSchema,
  PERMISO_DE_ORIGEN,
  type PendientesDespachoResponse,
} from "@/schemas/despacho/despacho";

/** ~5.000 cajas en Propios: la RPC tarda poco, pero el JSON pesa. */
export const maxDuration = 60;

const RpcSchema = z.object({
  total_foto: z.number().int().nonnegative(),
  filas: z.array(z.unknown()),
});

/**
 * GET /api/despacho/pendientes?origen=clientes|propios[&marca=<uuid|todas>] →
 * `PendientesDespachoResponse`: cajas pendientes (sin remito; Clientes además con pedido gaci)
 * de las marcas con el permiso de la pantalla (`despacho.clientes` / `despacho.propios`),
 * con cliente, canal y grupos ya resueltos (RPC `despacho_pendientes`).
 */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();

  const origen = OrigenDespachoSchema.safeParse(req.nextUrl.searchParams.get("origen"));
  if (!origen.success) return responderError("DATOS_INVALIDOS", "origen debe ser clientes o propios.", 400);
  const permiso = PERMISO_DE_ORIGEN[origen.data];

  const errorAuth = (error: AuthError["error"]) =>
    NextResponse.json<AuthError>({ error, permiso }, { status: 403, headers: { "Cache-Control": "no-store" } });

  const permitidas = marcasConPermiso(sesion, permiso);
  if (permitidas.length === 0) return errorAuth("SIN_PERMISO");

  const marca = req.nextUrl.searchParams.get("marca");
  let marcaIds = permitidas;
  if (marca !== null && marca !== "" && marca !== "todas") {
    if (!permitidas.includes(marca)) return errorAuth("MARCA_NO_PERMITIDA");
    marcaIds = [marca];
  }

  try {
    const [rpc, ultima] = await Promise.all([
      supabase.rpc("despacho_pendientes", { p_origen: origen.data, p_marcas: marcaIds }),
      supabase
        .from("ingesta_ejecuciones")
        .select("finalizada_en")
        .eq("modulo", "despacho")
        .eq("estado", "ok")
        .order("iniciada_en", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (rpc.error) throw new Error(`despacho_pendientes: ${rpc.error.message}`);
    if (ultima.error) throw new Error(`ingesta_ejecuciones: ${ultima.error.message}`);
    const datos = RpcSchema.parse(rpc.data);

    const cuerpo: z.input<typeof PendientesDespachoResponseSchema> = {
      origen: origen.data,
      actualizadoEn: (ultima.data?.finalizada_en as string | null | undefined) ?? null,
      totalFoto: datos.total_foto,
      filas: datos.filas as PendientesDespachoResponse["filas"],
    };
    return responderValidadoEn("despacho", "GET pendientes", PendientesDespachoResponseSchema, cuerpo);
  } catch (err) {
    console.error("[despacho] GET pendientes:", err);
    return responderError("ERROR_INTERNO", "Ocurrió un error inesperado. Intentá de nuevo.", 500);
  }
});
