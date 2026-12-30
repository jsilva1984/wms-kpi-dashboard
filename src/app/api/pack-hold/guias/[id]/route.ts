import type { NextRequest } from "next/server";

import { atender, idDe, leerDetalleGuia } from "@/lib/pack-hold/servidor";
import { DetalleGuiaSchema } from "@/schemas/pack-hold/packHold";

/** Lee el packing list del WMS. */
export const maxDuration = 120;

/** GET /api/pack-hold/guias/[id] → contenedores de la guía con sus SKU. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return atender("GET guias/[id]", ["pack_hold.posiciones"], DetalleGuiaSchema, ({ supabase }) => leerDetalleGuia(supabase, idDe(id)))(
    req,
  );
}
