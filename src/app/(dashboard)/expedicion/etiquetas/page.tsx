import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EtiquetasExpedicion } from "@/components/expedicion/EtiquetasExpedicion";
import { EtiquetasSkeleton } from "@/components/expedicion/EtiquetasSkeleton";

export const metadata: Metadata = {
  title: "Etiquetas · Expedición | WMS Pulse",
};

export default function EtiquetasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Etiquetas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Etiquetas con código de barras correlativo para identificar cada bulto. Los números nunca se repiten.
        </p>
      </div>
      <Suspense fallback={<EtiquetasSkeleton />}>
        <RequierePermiso permiso="expedicion.etiquetas" titulo="Etiquetas">
          <EtiquetasExpedicion />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
