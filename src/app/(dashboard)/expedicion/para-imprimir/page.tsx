import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { GuiasSkeleton } from "@/components/expedicion/GuiasSkeleton";
import { ParaImprimir } from "@/components/expedicion/ParaImprimir";

export const metadata: Metadata = {
  title: "Para imprimir · Expedición | WMS Pulse",
};

export default function ParaImprimirPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Para imprimir</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Guías de despacho pendientes de imprimir. Cada guía sale con sus copias y sus remitos.
        </p>
      </div>
      <Suspense fallback={<GuiasSkeleton kpis={4} />}>
        <RequierePermiso permiso="expedicion.para_imprimir" titulo="Para imprimir">
          <ParaImprimir />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
