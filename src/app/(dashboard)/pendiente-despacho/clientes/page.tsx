import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PendientesDespachoSkeleton } from "@/components/despacho/DespachoSkeletons";
import { PendientesDespacho } from "@/components/despacho/PendientesDespacho";

export const metadata: Metadata = {
  title: "Pendiente de Despacho · Clientes | WMS Pulse",
};

export default function PendienteDespachoClientesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Pendiente de Despacho · Clientes
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cajas de clientes ya armadas (Bandeja comercial) que todavía no tienen remito.
        </p>
      </div>
      <Suspense fallback={<PendientesDespachoSkeleton columnas={4} />}>
        <RequierePermiso permiso="despacho.clientes" titulo="Pendiente de Despacho · Clientes">
          <PendientesDespacho origen="clientes" />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
