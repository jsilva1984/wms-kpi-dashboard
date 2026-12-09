import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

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
          Evolución diaria de la preparación de pedidos ecom.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="ecom.por_fecha" titulo="Status Ecom · Por Fecha">
          <ModuloEnConstruccion
            titulo="Ecom por fecha"
            fase="F5"
            permiso="ecom.por_fecha"
            descripcion="Pedidos ecom agrupados por fecha de compra, con su avance de preparación y despacho."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
