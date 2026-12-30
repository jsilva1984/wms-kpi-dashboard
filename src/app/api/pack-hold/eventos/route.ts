import { atender, leerEventos } from "@/lib/pack-hold/servidor";
import { EventosResponseSchema } from "@/schemas/pack-hold/packHold";

/** GET /api/pack-hold/eventos → últimos días, más nuevo primero. */
export const GET = atender("GET eventos", ["pack_hold.eventos"], EventosResponseSchema, ({ supabase }) => leerEventos(supabase));
