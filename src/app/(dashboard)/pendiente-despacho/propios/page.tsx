import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PendientesDespachoSkeleton } from "@/components/despacho/DespachoSkeletons";
import { PendientesDespacho } from "@/components/despacho/PendientesDespacho";

export const metadata: Metadata = {
  title: "Pendiente de Despacho · Propios | WMS Pulse",
};

export default function PendienteDespachoPropiosPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Pendiente de Despacho · Propios
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cajas de tiendas propias ya armadas (Pre despacho) que todavía no tienen remito.
        </p>
      </div>
      <Suspense fallback={<PendientesDespachoSkeleton columnas={5} />}>
        <RequierePermiso permiso="despacho.propios" titulo="Pendiente de Despacho · Propios">
          <PendientesDespacho origen="propios" />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
