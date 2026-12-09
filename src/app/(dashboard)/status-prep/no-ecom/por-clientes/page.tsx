import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

export const metadata: Metadata = {
  title: "Status No Ecom · Por Clientes | WMS Pulse",
};

export default function StatusNoEcomPorClientesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status No Ecom · Por Clientes
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de preparación No Ecom agrupado por cliente destino.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="noecom.por_clientes" titulo="Status No Ecom · Por Clientes">
          <ModuloEnConstruccion
            titulo="No Ecom por clientes"
            fase="F4"
            permiso="noecom.por_clientes"
            descripcion="Pedidos, unidades y porcentaje de cumplimiento por cliente, para priorizar los más atrasados."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
