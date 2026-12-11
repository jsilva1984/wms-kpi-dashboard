import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ActualizarProductividadBarra } from "@/components/productividad/ActualizarProductividadBarra";
import { CoberturaProductividad } from "@/components/productividad/CoberturaProductividad";
import { ImportarExcelProductividadDialog } from "@/components/productividad/ImportarExcelProductividadDialog";
import { ProductividadSkeleton } from "@/components/productividad/ProductividadSkeletons";

export const metadata: Metadata = {
  title: "Productividad del CD | WMS Pulse",
};

export default function ProductividadPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Productividad del CD</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Fase 1: datos y actualización. Las vistas de análisis llegan en la próxima fase.
        </p>
      </div>
      <Suspense fallback={<ProductividadSkeleton />}>
        <RequierePermiso permiso="productividad.ver" titulo="Productividad del CD">
          <div className="flex flex-col gap-6">
            <ActualizarProductividadBarra />
            <CoberturaProductividad acciones={<ImportarExcelProductividadDialog />} />
          </div>
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
