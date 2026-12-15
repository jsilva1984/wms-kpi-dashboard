import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ResumenRem } from "@/components/remanentes/ResumenRem";
import { ResumenRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export const metadata: Metadata = {
  title: "Status Remanentes · Resumen | WMS Pulse",
};

export default function RemanentesResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Remanentes · Resumen</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de distribución de los archivos de remanentes por marca, archivo y grupo.
        </p>
      </div>
      <Suspense fallback={<ResumenRemSkeleton />}>
        <RequierePermiso permiso="remanentes.resumen" titulo="Status Remanentes · Resumen">
          <ResumenRem />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
