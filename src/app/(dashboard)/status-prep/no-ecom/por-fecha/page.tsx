import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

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
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="noecom.por_fecha" titulo="Status No Ecom · Por Fecha">
          <ModuloEnConstruccion
            titulo="No Ecom por fecha"
            fase="F4"
            permiso="noecom.por_fecha"
            descripcion="Pedidos y unidades agrupados por fecha de entrega, con su avance de preparación y despacho."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
