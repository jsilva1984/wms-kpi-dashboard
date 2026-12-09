import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

export const metadata: Metadata = {
  title: "Status No Ecom · Resumen | WMS Pulse",
};

export default function StatusNoEcomResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status No Ecom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Resumen del estado de preparación de pedidos mayoristas y retail.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="noecom.resumen" titulo="Status No Ecom · Resumen">
          <ModuloEnConstruccion
            titulo="Resumen No Ecom"
            fase="F4"
            permiso="noecom.resumen"
            descripcion="Totales de pedidos, unidades y avance de preparación por estado, con alertas de atraso por marca."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
