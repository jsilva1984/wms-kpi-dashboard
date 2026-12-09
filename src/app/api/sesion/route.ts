import { connection, NextResponse } from "next/server";

import { conSesion } from "@/lib/auth/sesion";

/**
 * GET /api/sesion
 * Devuelve la `Sesion` (contrato `SesionSchema`) del usuario autenticado.
 * Sin sesión → 401 `{ error: "NO_AUTENTICADO" }`.
 */
export const GET = conSesion(async (_req, { sesion }) => {
  // Con Cache Components: marca la ruta como dinámica (nunca prerenderizar).
  await connection();
  return NextResponse.json(sesion, {
    headers: { "Cache-Control": "no-store" },
  });
});
