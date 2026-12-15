import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { SeguimientoRem } from "@/components/seguimiento/SeguimientoRem";
import { SeguimientoSkeleton } from "@/components/seguimiento/SeguimientoSkeletons";

export const metadata: Metadata = {
  title: "Status Remanentes · Seguimiento | WMS Pulse",
};

export default function RemanentesSeguimientoPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Remanentes · Seguimiento</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Contenedores pedidos a los locales: predespacho y despacho
        </p>
      </div>
      <Suspense fallback={<SeguimientoSkeleton />}>
        <RequierePermiso permiso="remanentes.seguimiento" titulo="Status Remanentes · Seguimiento">
          <SeguimientoRem />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
