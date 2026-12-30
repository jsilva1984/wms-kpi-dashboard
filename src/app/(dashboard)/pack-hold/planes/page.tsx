import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PlanesRecogida } from "@/components/pack-hold/PlanesRecogida";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";

export const metadata: Metadata = {
  title: "Planes de Recogida · Pack and Hold | WMS Pulse",
};

export default function PlanesRecogidaPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Planes de Recogida</h1>
        <p className="mt-1 text-sm text-muted-foreground">Qué guías retira cada cliente y cuánto falta juntar.</p>
      </div>
      <Suspense fallback={<PackHoldSkeleton />}>
        <RequierePermiso permiso="pack_hold.planes" titulo="Planes de Recogida">
          <PlanesRecogida />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
