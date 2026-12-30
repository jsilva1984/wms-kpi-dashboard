import { atender, buscarContenedor, cuerpoDe } from "@/lib/pack-hold/servidor";
import { ContenedorBodySchema, ResultadoSchema } from "@/schemas/pack-hold/packHold";

/** Puede buscar el contenedor en el WMS. */
export const maxDuration = 120;

/** POST /api/pack-hold/contenedor `{ contenedor }` → a qué guía pertenece. */
export const POST = atender(
  "POST contenedor",
  ["pack_hold.handheld", "pack_hold.corregir"],
  ResultadoSchema,
  async ({ req, supabase }) => buscarContenedor(supabase, (await cuerpoDe(req, ContenedorBodySchema)).contenedor),
);
