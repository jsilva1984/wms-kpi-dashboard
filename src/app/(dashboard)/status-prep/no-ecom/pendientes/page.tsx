import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PendientesNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PendientesNoEcom } from "@/components/noecom/PendientesNoEcom";

export const metadata: Metadata = {
  title: "Status No Ecom · Pendientes de planificar | WMS Pulse",
};

export default function StatusNoEcomPendientesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status No Ecom · Pendientes de planificar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Líneas (pedido + grupo) en OD_PENDIENTE con unidades sin planificar.
        </p>
      </div>
      <Suspense fallback={<PendientesNoEcomSkeleton />}>
        <RequierePermiso permiso="noecom.pendientes" titulo="Status No Ecom · Pendientes de planificar">
          <PendientesNoEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
