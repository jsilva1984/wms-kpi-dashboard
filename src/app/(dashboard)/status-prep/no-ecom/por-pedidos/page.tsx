import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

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
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="noecom.por_pedidos" titulo="Status No Ecom · Por Pedidos">
          <ModuloEnConstruccion
            titulo="No Ecom por pedidos"
            fase="F4"
            permiso="noecom.por_pedidos"
            descripcion="Listado de pedidos con estado, unidades pedidas vs preparadas y tiempo transcurrido desde la liberación."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
