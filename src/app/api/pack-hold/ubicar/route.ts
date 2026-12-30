import { atender, cuerpoDe, ubicar } from "@/lib/pack-hold/servidor";
import { ResultadoSchema, UbicarBodySchema } from "@/schemas/pack-hold/packHold";

/** Puede buscar el contenedor en el WMS. */
export const maxDuration = 120;

/** POST /api/pack-hold/ubicar `{ contenedor, posicion }` → registra la posición de la guía. */
export const POST = atender(
  "POST ubicar",
  ["pack_hold.handheld", "pack_hold.corregir"],
  ResultadoSchema,
  async ({ req, supabase }) => {
    const { contenedor, posicion } = await cuerpoDe(req, UbicarBodySchema);
    return ubicar(supabase, contenedor, posicion);
  },
);
