import { connection } from "next/server";
import { z } from "zod";

import { conSesion } from "@/lib/auth/sesion";
import { buildOverviewMock, DEFAULT_WAREHOUSE_ID } from "@/lib/wms/overview-mock";
import { OverviewResponseSchema } from "@/schemas/wms/overview";

/**
 * GET /api/wms-proxy/overview
 * Proxy server-side hacia el WMS (actualmente MOCK). Las credenciales nunca
 * salen del servidor: solo se usan variables de entorno SIN prefijo NEXT_PUBLIC_.
 * Requiere sesión: sin sesión → 401 `{ error: "NO_AUTENTICADO" }`.
 */
export const GET = conSesion(async (): Promise<Response> => {
  // Con Cache Components, `connection()` marca la ruta como dinámica
  // (no se prerenderiza en build) antes de leer la hora actual.
  await connection();

  const now = new Date();
  const warehouseId = process.env.WMS_WAREHOUSE_ID || DEFAULT_WAREHOUSE_ID;

  // TODO(wms): reemplazar el mock por la llamada real al WMS (solo server-side):
  //   const res = await fetch(`${process.env.WMS_BASE_URL}/...`, {
  //     headers: { Authorization: `Bearer ${process.env.WMS_API_KEY}` },
  //     cache: "no-store",
  //   });
  // La respuesta cruda deberá validarse con un esquema Zod de ENTRADA
  // (p.ej. src/schemas/wms/raw/overview.ts) y transformarse con un mapper
  // hacia `OverviewResponse` antes de la validación de salida de abajo.
  const candidate = buildOverviewMock(now, warehouseId);

  const parsed = OverviewResponseSchema.safeParse(candidate);
  if (!parsed.success) {
    console.error(
      "[wms-proxy/overview] Violación de contrato:\n" + z.prettifyError(parsed.error),
      parsed.error.issues,
    );
    return Response.json(
      { error: "WMS_CONTRACT_VIOLATION" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(parsed.data, {
    headers: { "Cache-Control": "no-store" },
  });
});
