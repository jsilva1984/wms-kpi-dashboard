import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PredespachoDespacho } from "@/components/predespacho/Predespacho";
import { PredespachoSkeleton } from "@/components/predespacho/PredespachoSkeleton";

export const metadata: Metadata = {
  title: "Pendiente de Despacho · Predespacho | WMS Pulse",
};

export default function PendienteDespachoPredespachoPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Pendiente de Despacho · Predespacho</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Planes de predespacho: contenedores ya preparados con su local → generar remitos en el WMS
        </p>
      </div>
      <Suspense fallback={<PredespachoSkeleton />}>
        <RequierePermiso permiso="despacho.predespacho" titulo="Pendiente de Despacho · Predespacho">
          <PredespachoDespacho />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
