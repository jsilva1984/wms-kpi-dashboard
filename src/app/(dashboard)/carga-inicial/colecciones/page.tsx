import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ColeccionesCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import { ColeccionesCI } from "@/components/carga-inicial/ColeccionesCI";

export const metadata: Metadata = {
  title: "Status Carga Inicial · Colecciones | WMS Pulse",
};

export default function CargaInicialColeccionesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status Carga Inicial · Colecciones
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de cada colección según sus artículos master.
        </p>
      </div>
      <Suspense fallback={<ColeccionesCISkeleton />}>
        <RequierePermiso permiso="carga_inicial.colecciones" titulo="Status Carga Inicial · Colecciones">
          <ColeccionesCI />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
