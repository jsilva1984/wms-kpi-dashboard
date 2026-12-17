import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ClientesExportacion } from "@/components/exportaciones/ClientesExportacion";
import { ClientesSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export const metadata: Metadata = {
  title: "Clientes · Exportaciones | WMS Pulse",
};

export default function ClientesExportacionPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Clientes de exportación</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Destinatario / importador de cada país. Lo usan Crear PL y Crear rótulos.
        </p>
      </div>
      <Suspense fallback={<ClientesSkeleton />}>
        <RequierePermiso permiso="exportaciones.clientes" titulo="Clientes de exportación">
          <ClientesExportacion />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
