import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { PorClientesNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PorClientesNoEcom } from "@/components/noecom/PorClientesNoEcom";

export const metadata: Metadata = {
  title: "Status No Ecom · Por Clientes | WMS Pulse",
};

export default function StatusNoEcomPorClientesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Status No Ecom · Por Clientes
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de preparación No Ecom agrupado por cliente destino.
        </p>
      </div>
      <Suspense fallback={<PorClientesNoEcomSkeleton />}>
        <RequierePermiso permiso="noecom.por_clientes" titulo="Status No Ecom · Por Clientes">
          <PorClientesNoEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
