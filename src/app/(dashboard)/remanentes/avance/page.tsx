import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { AvancePlan } from "@/components/avance/AvancePlan";
import { AvancePlanSkeleton } from "@/components/avance/AvanceSkeletons";

export const metadata: Metadata = {
  title: "Status Remanentes · Avance Plan | WMS Pulse",
};

export default function RemanentesAvancePage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Remanentes · Avance Plan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance real contra el plan: necesidad por día, producción y unidades pendientes.
        </p>
      </div>
      <Suspense fallback={<AvancePlanSkeleton />}>
        <RequierePermiso permiso="remanentes.avance" titulo="Status Remanentes · Avance Plan">
          <AvancePlan modulo="remanentes" />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
