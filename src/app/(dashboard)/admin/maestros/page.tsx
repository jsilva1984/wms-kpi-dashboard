import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin } from "@/components/admin/AdminSkeletons";
import { MaestrosAdmin } from "@/components/admin/maestros/MaestrosAdmin";
import { MaestrosSkeleton } from "@/components/admin/maestros/MaestrosSkeleton";

export const metadata: Metadata = {
  title: "Maestros | WMS Pulse",
};

export default function MaestrosPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Maestros"
        descripcion="Clientes, grupos de despacho, pedidos REMA manuales y asignaciones de Status No Ecom, y los feriados que usa Avance Plan."
      />
      <Suspense fallback={<MaestrosSkeleton />}>
        <RequierePermiso soloAdmin titulo="Maestros">
          <MaestrosAdmin />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
