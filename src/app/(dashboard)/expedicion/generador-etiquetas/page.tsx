import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { GeneradorEtiquetas } from "@/components/expedicion/generador/GeneradorEtiquetas";
import { GeneradorSkeleton } from "@/components/expedicion/generador/GeneradorSkeleton";

export const metadata: Metadata = {
  title: "Generador de etiquetas · Expedición | WMS Pulse",
};

export default function GeneradorEtiquetasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Generador de etiquetas</h1>
        <p className="mt-1 text-sm text-muted-foreground">Armá una etiqueta, guardala como modelo e imprimila en la Zebra.</p>
      </div>
      <Suspense fallback={<GeneradorSkeleton />}>
        <RequierePermiso permiso="expedicion.generador_etiquetas" titulo="Generador de etiquetas">
          <GeneradorEtiquetas />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
