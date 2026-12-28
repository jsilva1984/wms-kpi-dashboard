import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { GuiasImpresas } from "@/components/expedicion/GuiasImpresas";
import { GuiasSkeleton } from "@/components/expedicion/GuiasSkeleton";

export const metadata: Metadata = {
  title: "Guías impresas · Expedición | WMS Pulse",
};

export default function GuiasImpresasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Guías impresas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Últimas guías impresas, con quién las imprimió y cuándo. Desde acá se pueden reimprimir.
        </p>
      </div>
      <Suspense fallback={<GuiasSkeleton kpis={2} />}>
        <RequierePermiso permiso="expedicion.guias_impresas" titulo="Guías impresas">
          <GuiasImpresas />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
