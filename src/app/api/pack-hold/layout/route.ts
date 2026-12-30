import { atender, cuerpoDe, importarLayout } from "@/lib/pack-hold/servidor";
import { LayoutBodySchema, LayoutResponseSchema } from "@/schemas/pack-hold/packHold";

/** POST /api/pack-hold/layout `{ filas }` → reemplaza el layout completo. */
export const POST = atender("POST layout", ["pack_hold.zonas"], LayoutResponseSchema, async ({ req, supabase }) =>
  importarLayout(supabase, (await cuerpoDe(req, LayoutBodySchema)).filas),
);
