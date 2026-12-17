import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { CrearRotulos } from "@/components/exportaciones/CrearRotulos";
import { CrearRotulosSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export const metadata: Metadata = {
  title: "Crear rótulos · Exportaciones | WMS Pulse",
};

export default function CrearRotulosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Crear rótulos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Un rótulo por bulto desde el Excel del PL, con kg brutos y netos, importador y origen de la mercadería.
        </p>
      </div>
      <Suspense fallback={<CrearRotulosSkeleton />}>
        <RequierePermiso permiso="exportaciones.rotulos" titulo="Crear rótulos">
          <CrearRotulos />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
