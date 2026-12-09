import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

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
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="ecom.por_pedidos" titulo="Status Ecom · Por Pedidos">
          <ModuloEnConstruccion
            titulo="Ecom por pedidos"
            fase="F5"
            permiso="ecom.por_pedidos"
            descripcion="Listado de pedidos ecom con estado, unidades y tiempo desde la compra, para detectar atrasos."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
