import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { HistoricoDespachados } from "@/components/expedicion/HistoricoDespachados";
import { HistoricoDespachadosSkeleton } from "@/components/expedicion/HojaRutaSkeleton";

export const metadata: Metadata = {
  title: "Histórico Despachados · Expedición | WMS Pulse",
};

export default function HistoricoDespachadosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Histórico Despachados</h1>
        <p className="mt-1 text-sm text-muted-foreground">Interlocales que ya salieron y en qué hoja de ruta.</p>
      </div>
      <Suspense fallback={<HistoricoDespachadosSkeleton />}>
        <RequierePermiso permiso="expedicion.historico_despachados" titulo="Histórico Despachados">
          <HistoricoDespachados />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
