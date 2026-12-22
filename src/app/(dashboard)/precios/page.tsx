import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PreciosSkeleton } from "@/components/precios/PreciosSkeleton";
import { PreciosTransferir } from "@/components/precios/PreciosTransferir";

export const metadata: Metadata = {
  title: "Precios | WMS Pulse",
};

export default function PreciosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Precios</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Escaneá los SKU que van al sector de precios, validá de qué PT salen (la más nueva con stock) y transferilos a una PA.
        </p>
      </div>
      <Suspense fallback={<PreciosSkeleton />}>
        <RequierePermiso permiso="precios.transferir" titulo="Precios">
          <PreciosTransferir />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
