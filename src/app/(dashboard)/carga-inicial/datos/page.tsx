import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { CargaDatosCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import { CargaDatosCI } from "@/components/carga-inicial/CargaDatosCI";

export const metadata: Metadata = {
  title: "Status Carga Inicial · Carga Datos | WMS Pulse",
};

export default function CargaInicialDatosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Carga Inicial · Carga Datos
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Plan, temporada de seguimiento y artículos master por colección.
        </p>
      </div>
      <Suspense fallback={<CargaDatosCISkeleton />}>
        <RequierePermiso permiso="carga_inicial.datos" titulo="Status Carga Inicial · Carga Datos">
          <CargaDatosCI />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
