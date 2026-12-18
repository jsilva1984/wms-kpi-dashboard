import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { OlasEcom } from "@/components/planificar/olas-ecom/OlasEcom";
import { OlasEcomSkeleton } from "@/components/planificar/olas-ecom/OlasEcomSkeleton";

export const metadata: Metadata = {
  title: "Olas Ecom · Planeamiento | WMS Pulse",
};

export default function OlasEcomPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Olas Ecom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Intralog y Meli: armá las olas de los pedidos Ecom pendientes (FIFO) y mandalas al WMS por endpoint, con tu usuario.
        </p>
      </div>
      <Suspense fallback={<OlasEcomSkeleton />}>
        {/* Ver con `ecom.planificar`; el botón de planificar exige además `ecom.planificar_ejecutar` (lo resuelve la pantalla). */}
        <RequierePermiso permiso="ecom.planificar" titulo="Olas Ecom">
          <OlasEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
