import { atender, leerGuias } from "@/lib/pack-hold/servidor";
import { GuiasResponseSchema } from "@/schemas/pack-hold/packHold";

/** GET /api/pack-hold/guias → guías pendientes con sus posiciones y su plan. */
export const GET = atender("GET guias", ["pack_hold.posiciones"], GuiasResponseSchema, ({ supabase, sesion }) =>
  leerGuias(supabase, sesion),
);
