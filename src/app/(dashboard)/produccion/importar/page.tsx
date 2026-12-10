import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ImportarProduccion } from "@/components/produccion/ImportarProduccion";
import { ImportarProduccionSkeleton } from "@/components/produccion/ProduccionSkeletons";

export const metadata: Metadata = {
  title: "Producción · Importar | WMS Pulse",
};

export default function ProduccionImportarPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Producción · Importar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Lectura de la productividad por marca desde el WMS para un rango de fechas.
        </p>
      </div>
      <Suspense fallback={<ImportarProduccionSkeleton />}>
        <RequierePermiso permiso="produccion.importar" titulo="Producción · Importar">
          <ImportarProduccion />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
