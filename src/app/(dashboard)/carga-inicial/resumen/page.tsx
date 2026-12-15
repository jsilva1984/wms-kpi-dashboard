import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ResumenCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import { ResumenCI } from "@/components/carga-inicial/ResumenCI";

export const metadata: Metadata = {
  title: "Status Carga Inicial · Resumen | WMS Pulse",
};

export default function CargaInicialResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Carga Inicial · Resumen
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de distribución de los pedidos de Carga Inicial por marca, curva y grupo.
        </p>
      </div>
      <Suspense fallback={<ResumenCISkeleton />}>
        <RequierePermiso permiso="carga_inicial.resumen" titulo="Status Carga Inicial · Resumen">
          <ResumenCI />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
