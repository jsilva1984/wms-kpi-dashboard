import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PorPedidosNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PorPedidosNoEcom } from "@/components/noecom/PorPedidosNoEcom";

export const metadata: Metadata = {
  title: "Status No Ecom · Por Pedidos | WMS Pulse",
};

export default function StatusNoEcomPorPedidosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status No Ecom · Por Pedidos
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Detalle pedido por pedido de la preparación No Ecom.
        </p>
      </div>
      <Suspense fallback={<PorPedidosNoEcomSkeleton />}>
        <RequierePermiso permiso="noecom.por_pedidos" titulo="Status No Ecom · Por Pedidos">
          <PorPedidosNoEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
