import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PorFechaEcomSkeleton } from "@/components/ecom/EcomSkeletons";
import { PorFechaEcom } from "@/components/ecom/PorFechaEcom";

export const metadata: Metadata = {
  title: "Status Ecom · Por Fecha | WMS Pulse",
};

export default function StatusEcomPorFechaPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Ecom · Por Fecha
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance diario de la preparación de pedidos ecom, por fecha y marca.
        </p>
      </div>
      <Suspense fallback={<PorFechaEcomSkeleton />}>
        <RequierePermiso permiso="ecom.por_fecha" titulo="Status Ecom · Por Fecha">
          <PorFechaEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
