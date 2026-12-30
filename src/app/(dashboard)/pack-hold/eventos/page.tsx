import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EventosPackHold } from "@/components/pack-hold/EventosPackHold";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";

export const metadata: Metadata = {
  title: "Eventos · Pack and Hold | WMS Pulse",
};

export default function EventosPackHoldPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Eventos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Todo lo que se registró en los últimos 30 días, también lo rechazado.</p>
      </div>
      <Suspense fallback={<PackHoldSkeleton />}>
        <RequierePermiso permiso="pack_hold.eventos" titulo="Eventos">
          <EventosPackHold />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
