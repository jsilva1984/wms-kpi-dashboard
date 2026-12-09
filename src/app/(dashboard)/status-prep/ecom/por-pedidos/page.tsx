import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PorPedidosEcomSkeleton } from "@/components/ecom/EcomSkeletons";
import { PorPedidosEcom } from "@/components/ecom/PorPedidosEcom";

export const metadata: Metadata = {
  title: "Status Ecom · Por Pedidos | WMS Pulse",
};

export default function StatusEcomPorPedidosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Ecom · Por Pedidos
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Detalle pedido por pedido de la preparación ecom.
        </p>
      </div>
      <Suspense fallback={<PorPedidosEcomSkeleton />}>
        <RequierePermiso permiso="ecom.por_pedidos" titulo="Status Ecom · Por Pedidos">
          <PorPedidosEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
