import { actualizar, atender, cuerpoDe, exigirPermiso } from "@/lib/pack-hold/servidor";
import { ActualizarBodySchema, ActualizarResponseSchema } from "@/schemas/pack-hold/packHold";

/** Lee guías y contenedores del WMS. */
export const maxDuration = 120;

/** POST /api/pack-hold/actualizar `{ forzar }`. Sin forzar lee solo si la última lectura quedó vieja. */
export const POST = atender(
  "POST actualizar",
  ["pack_hold.posiciones", "pack_hold.planes", "pack_hold.corregir", "pack_hold.actualizar", "pack_hold.handheld"],
  ActualizarResponseSchema,
  async ({ req, sesion, supabase }) => {
    const { forzar } = await cuerpoDe(req, ActualizarBodySchema);
    if (forzar) exigirPermiso(sesion, "pack_hold.actualizar");
    return actualizar(supabase, forzar);
  },
);
