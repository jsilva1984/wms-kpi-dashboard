import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { TableroProductividad } from "@/components/productividad/analisis/TableroProductividad";
import { TableroProductividadSkeleton } from "@/components/productividad/analisis/TableroSkeletons";

export const metadata: Metadata = {
  title: "Productividad del CD | WMS Pulse",
};

export default function ProductividadPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Productividad del CD</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Productividad por proceso, operario y marca a partir del WMS.
        </p>
      </div>
      <Suspense fallback={<TableroProductividadSkeleton />}>
        <RequierePermiso permiso="productividad.ver" titulo="Productividad del CD">
          <TableroProductividad />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
