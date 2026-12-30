import type { NextRequest } from "next/server";

import { atender, cancelarPlan, idDe } from "@/lib/pack-hold/servidor";
import { OkSchema } from "@/schemas/pack-hold/packHold";

/** POST /api/pack-hold/planes/[id]/cancelar. Las posiciones siguen ocupadas. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return atender("POST planes/cancelar", ["pack_hold.planes"], OkSchema, async ({ supabase }) => cancelarPlan(supabase, idDe(id)))(req);
}
