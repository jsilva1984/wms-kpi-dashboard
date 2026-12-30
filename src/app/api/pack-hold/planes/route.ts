import { atender, crearPlan, cuerpoDe, exigirPermiso, leerPlanes } from "@/lib/pack-hold/servidor";
import { CrearPlanBodySchema, CrearPlanResponseSchema, PlanesResponseSchema } from "@/schemas/pack-hold/packHold";

/**
 * /api/pack-hold/planes
 *  - GET (`?activos=1`: solo activos y sin disponibles; alcanza con handheld) → `PlanesResponse`.
 *  - POST `{ cabIds }` → crea el plan → `{ id, codigo }`.
 */

export const GET = atender(
  "GET planes",
  ["pack_hold.planes", "pack_hold.handheld"],
  PlanesResponseSchema,
  async ({ req, sesion, supabase }) => {
    const soloActivos = req.nextUrl.searchParams.get("activos") === "1";
    if (!soloActivos) exigirPermiso(sesion, "pack_hold.planes");
    return leerPlanes(supabase, soloActivos);
  },
);

export const POST = atender("POST planes", ["pack_hold.planes"], CrearPlanResponseSchema, async ({ req, supabase }) =>
  crearPlan(supabase, (await cuerpoDe(req, CrearPlanBodySchema)).cabIds),
);
