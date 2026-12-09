import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ResumenEcomSkeleton } from "@/components/ecom/EcomSkeletons";
import { ResumenEcom } from "@/components/ecom/ResumenEcom";

export const metadata: Metadata = {
  title: "Status Ecom · Resumen | WMS Pulse",
};

export default function StatusEcomResumenPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status Ecom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Resumen del estado de preparación de pedidos de e-commerce (MELI e INTRALOG).
        </p>
      </div>
      <Suspense fallback={<ResumenEcomSkeleton />}>
        <RequierePermiso permiso="ecom.resumen" titulo="Status Ecom · Resumen">
          <ResumenEcom />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
