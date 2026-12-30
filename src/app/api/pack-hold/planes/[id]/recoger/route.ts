import type { NextRequest } from "next/server";

import { atender, cuerpoDe, idDe, recoger } from "@/lib/pack-hold/servidor";
import { RecogerBodySchema, ResultadoSchema } from "@/schemas/pack-hold/packHold";

/** POST /api/pack-hold/planes/[id]/recoger `{ contenedor, posicion }`. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return atender("POST planes/recoger", ["pack_hold.handheld"], ResultadoSchema, async ({ req: r, supabase }) => {
    const { contenedor, posicion } = await cuerpoDe(r, RecogerBodySchema);
    return recoger(supabase, idDe(id), posicion, contenedor);
  })(req);
}
