import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

export const metadata: Metadata = {
  title: "Producción · Resumen | WMS Pulse",
};

export default function ProduccionResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Producción</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Productividad del depósito por operario, tarea y marca.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso permiso="produccion.resumen" titulo="Producción · Resumen">
          <ModuloEnConstruccion
            titulo="Resumen de Producción"
            fase="F6"
            permiso="produccion.resumen"
            descripcion="Unidades procesadas por hora, operario y tipo de tarea, con comparación contra el objetivo del turno."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
