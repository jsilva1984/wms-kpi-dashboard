import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PendientesEcomSkeleton } from "@/components/ecom/EcomSkeletons";
import { PendientesEcom } from "@/components/ecom/PendientesEcom";

export const metadata: Metadata = {
  title: "Status Ecom · Pendientes | WMS Pulse",
};

export default function StatusEcomPendientesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Ecom · Pendientes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pedidos Ecom frenados por etapa: planificar, pickear o separar.
        </p>
      </div>
      <Suspense fallback={<PendientesEcomSkeleton />}>
        <RequierePermiso permiso="ecom.pendientes" titulo="Status Ecom · Pendientes">
          <PendientesEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
