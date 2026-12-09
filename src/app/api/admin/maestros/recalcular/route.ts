import { connection } from "next/server";

import { conAdmin } from "@/lib/auth/sesion";
import { responderEscritura } from "@/lib/maestros/http";

export const maxDuration = 60;

/** POST /api/admin/maestros/recalcular — solo recalcula derivados (sin cambiar maestros). */
export const POST = conAdmin(async (_req, { supabase }) => {
  await connection();
  return responderEscritura(
    supabase,
    "POST /api/admin/maestros/recalcular",
    "Canal, cliente y grupo recalculados.",
  );
});
