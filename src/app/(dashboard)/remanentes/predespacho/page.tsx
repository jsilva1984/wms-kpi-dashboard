import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PredespachoRem } from "@/components/predespacho/PredespachoRem";
import { PredespachoSkeleton } from "@/components/predespacho/PredespachoSkeleton";

export const metadata: Metadata = {
  title: "Status Remanentes · Predespacho | WMS Pulse",
};

export default function RemanentesPredespachoPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Remanentes · Predespacho</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Planes de predespacho: contenedores preparados → local destino
        </p>
      </div>
      <Suspense fallback={<PredespachoSkeleton />}>
        <RequierePermiso permiso="remanentes.predespacho" titulo="Status Remanentes · Predespacho">
          <PredespachoRem />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
