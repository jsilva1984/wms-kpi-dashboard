import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PosicionesGuias } from "@/components/pack-hold/PosicionesGuias";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";

export const metadata: Metadata = {
  title: "Posiciones y Guías · Pack and Hold | WMS Pulse",
};

export default function PosicionesGuiasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Posiciones y Guías</h1>
        <p className="mt-1 text-sm text-muted-foreground">Guías de franquicia sin despachar y en qué posición del rack está cada una.</p>
      </div>
      <Suspense fallback={<PackHoldSkeleton kpis />}>
        <RequierePermiso permiso="pack_hold.posiciones" titulo="Posiciones y Guías">
          <PosicionesGuias />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
