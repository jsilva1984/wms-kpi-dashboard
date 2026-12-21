import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { BannerTemporal } from "@/components/maestros/BannerTemporal";
import { PlanificarPedidos } from "@/components/planificar/PlanificarPedidos";
import { PlanificarSkeleton } from "@/components/planificar/PlanificarSkeleton";

export const metadata: Metadata = {
  title: "Planificar pedidos · No Ecom | WMS Pulse",
};

export default function PlanificarPedidosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Planificar pedidos · No Ecom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Reposición y B2B: armá planes y mandalos al WMS por endpoint, con tu usuario.
        </p>
      </div>
      <BannerTemporal />
      <Suspense fallback={<PlanificarSkeleton />}>
        <RequierePermiso permiso="noecom.planificar" titulo="Planificar pedidos · No Ecom">
          <PlanificarPedidos />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
