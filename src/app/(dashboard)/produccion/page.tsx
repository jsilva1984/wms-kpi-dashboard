import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ResumenProduccion } from "@/components/produccion/ResumenProduccion";
import { ResumenProduccionSkeleton } from "@/components/produccion/ProduccionSkeletons";

export const metadata: Metadata = {
  title: "Producción · Resumen | WMS Pulse",
};

export default function ProduccionResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Producción por Proceso
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Unidades procesadas y usuarios únicos por fecha y tipo de proceso.
        </p>
      </div>
      <Suspense fallback={<ResumenProduccionSkeleton />}>
        <RequierePermiso permiso="produccion.resumen" titulo="Producción · Resumen">
          <ResumenProduccion />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
