import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { HistoricoEscaneos } from "@/components/expedicion/HistoricoEscaneos";
import { HistoricoEscaneosSkeleton } from "@/components/expedicion/HistoricoEscaneosSkeleton";

export const metadata: Metadata = {
  title: "Histórico de Escaneos · Expedición | WMS Pulse",
};

export default function HistoricoEscaneosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Histórico de Escaneos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Controles de bultos por hoja de ruta: qué se escaneó y qué faltó.</p>
      </div>
      <Suspense fallback={<HistoricoEscaneosSkeleton />}>
        <RequierePermiso permiso="expedicion.historico_escaneos" titulo="Histórico de Escaneos">
          <HistoricoEscaneos />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
