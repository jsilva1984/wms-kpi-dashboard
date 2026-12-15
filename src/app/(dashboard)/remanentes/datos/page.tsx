import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { CargaDatosRem } from "@/components/remanentes/CargaDatosRem";
import { CargaDatosRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export const metadata: Metadata = {
  title: "Status Remanentes · Carga Datos | WMS Pulse",
};

export default function RemanentesDatosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Remanentes · Carga Datos
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Archivos cargados a mano y plan de Remanentes.
        </p>
      </div>
      <Suspense fallback={<CargaDatosRemSkeleton />}>
        <RequierePermiso permiso="remanentes.datos" titulo="Status Remanentes · Carga Datos">
          <CargaDatosRem />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
