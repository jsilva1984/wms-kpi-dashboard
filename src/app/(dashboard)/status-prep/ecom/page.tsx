import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

export const metadata: Metadata = {
  title: "Status Ecom · Resumen | WMS Pulse",
};

export default function StatusEcomResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Ecom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Resumen del estado de preparación de pedidos de e-commerce.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="ecom.resumen" titulo="Status Ecom · Resumen">
          <ModuloEnConstruccion
            titulo="Resumen Ecom"
            fase="F5"
            permiso="ecom.resumen"
            descripcion="Pedidos ecom pendientes, en preparación y listos para despacho, con alertas de SLA por marca."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
