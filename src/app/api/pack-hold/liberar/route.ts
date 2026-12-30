import { atender, cuerpoDe, liberar } from "@/lib/pack-hold/servidor";
import { LiberarBodySchema, ResultadoSchema } from "@/schemas/pack-hold/packHold";

/** POST /api/pack-hold/liberar `{ posicion }`. */
export const POST = atender("POST liberar", ["pack_hold.corregir"], ResultadoSchema, async ({ req, supabase }) =>
  liberar(supabase, (await cuerpoDe(req, LiberarBodySchema)).posicion),
);
