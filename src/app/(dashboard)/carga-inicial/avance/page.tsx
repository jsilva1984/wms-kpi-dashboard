import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { AvancePlan } from "@/components/avance/AvancePlan";
import { AvancePlanSkeleton } from "@/components/avance/AvanceSkeletons";

export const metadata: Metadata = {
  title: "Status Carga Inicial · Avance Plan | WMS Pulse",
};

export default function CargaInicialAvancePage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Carga Inicial · Avance Plan
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance real contra el plan: necesidad por día, producción y unidades pendientes.
        </p>
      </div>
      <Suspense fallback={<AvancePlanSkeleton conArchivos />}>
        <RequierePermiso permiso="carga_inicial.avance" titulo="Status Carga Inicial · Avance Plan">
          <AvancePlan modulo="carga_inicial" />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
