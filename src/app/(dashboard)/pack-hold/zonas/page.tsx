import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ZonasHabilitadas } from "@/components/pack-hold/ZonasHabilitadas";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";

export const metadata: Metadata = {
  title: "Zonas Habilitadas · Pack and Hold | WMS Pulse",
};

export default function ZonasHabilitadasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Zonas Habilitadas</h1>
        <p className="mt-1 text-sm text-muted-foreground">Qué zonas del almacén aceptan guías, y el layout de posiciones.</p>
      </div>
      <Suspense fallback={<PackHoldSkeleton />}>
        <RequierePermiso permiso="pack_hold.zonas" titulo="Zonas Habilitadas">
          <ZonasHabilitadas />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
