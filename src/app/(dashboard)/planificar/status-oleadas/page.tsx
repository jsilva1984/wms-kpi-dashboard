import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { StatusOleadas } from "@/components/planificar/status-oleadas/StatusOleadas";
import { StatusOleadasSkeleton } from "@/components/planificar/status-oleadas/StatusOleadasSkeleton";

export const metadata: Metadata = {
  title: "Status de oleadas · Planeamiento | WMS Pulse",
};

export default function StatusOleadasPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Status de oleadas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avance de picking y separación de cada oleada, en total y por piso, en vivo del WMS. Solo lee.
        </p>
      </div>
      <Suspense fallback={<StatusOleadasSkeleton />}>
        <RequierePermiso algunPermiso={["noecom.planificar", "ecom.planificar"]} titulo="Status de oleadas">
          <StatusOleadas />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
