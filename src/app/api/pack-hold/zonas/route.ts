import { atender, cambiarZona, cuerpoDe, leerZonas } from "@/lib/pack-hold/servidor";
import { OkSchema, ZonaBodySchema, ZonasResponseSchema } from "@/schemas/pack-hold/packHold";

/** /api/pack-hold/zonas — GET → `ZonasResponse`; PUT `{ zona, habilitada }` → la habilita o deshabilita. */

export const GET = atender("GET zonas", ["pack_hold.zonas"], ZonasResponseSchema, ({ supabase }) => leerZonas(supabase));

export const PUT = atender("PUT zonas", ["pack_hold.zonas"], OkSchema, async ({ req, supabase }) => {
  const { zona, habilitada } = await cuerpoDe(req, ZonaBodySchema);
  return cambiarZona(supabase, zona, habilitada);
});
