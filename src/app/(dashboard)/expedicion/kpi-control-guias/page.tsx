import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { KpiControlGuias } from "@/components/expedicion/KpiControlGuias";
import { KpiControlGuiasSkeleton } from "@/components/expedicion/KpiControlGuiasSkeleton";

export const metadata: Metadata = {
  title: "KPI de control de guías · Expedición | WMS Pulse",
};

export default function KpiControlGuiasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">KPI de control de guías</h1>
        <p className="mt-1 text-sm text-muted-foreground">Guías, bultos y tiempo de control por usuario, mes a mes.</p>
      </div>
      <Suspense fallback={<KpiControlGuiasSkeleton />}>
        <RequierePermiso permiso="expedicion.kpi_control_guias" titulo="KPI de control de guías">
          <KpiControlGuias />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
