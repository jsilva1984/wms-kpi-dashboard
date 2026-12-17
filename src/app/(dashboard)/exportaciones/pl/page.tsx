import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { CrearPL } from "@/components/exportaciones/CrearPL";
import { CrearPlSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export const metadata: Metadata = {
  title: "Crear PL · Exportaciones | WMS Pulse",
};

export default function CrearPlPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Crear PL</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Packing list de exportación desde el Excel: pesos netos por renglón y PDF listo para el despacho.
        </p>
      </div>
      <Suspense fallback={<CrearPlSkeleton />}>
        <RequierePermiso permiso="exportaciones.pl" titulo="Crear PL">
          <CrearPL />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
