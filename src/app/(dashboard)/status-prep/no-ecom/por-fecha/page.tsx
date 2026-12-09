import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PorFechaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PorFechaNoEcom } from "@/components/noecom/PorFechaNoEcom";

export const metadata: Metadata = {
  title: "Status No Ecom · Por Fecha | WMS Pulse",
};

export default function StatusNoEcomPorFechaPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status No Ecom · Por Fecha
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Evolución diaria de la preparación de pedidos No Ecom.
        </p>
      </div>
      <Suspense fallback={<PorFechaNoEcomSkeleton />}>
        <RequierePermiso permiso="noecom.por_fecha" titulo="Status No Ecom · Por Fecha">
          <PorFechaNoEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
