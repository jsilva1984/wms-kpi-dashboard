import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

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
          Carga de planillas de productividad exportadas del WMS.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="produccion.importar" titulo="Producción · Importar">
          <ModuloEnConstruccion
            titulo="Importar producción"
            fase="F6"
            permiso="produccion.importar"
            descripcion="Subí el archivo del WMS, revisá la vista previa validada y confirmá la importación por marca."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
