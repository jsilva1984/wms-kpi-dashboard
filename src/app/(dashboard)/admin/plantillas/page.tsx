import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { PlantillasAdmin } from "@/components/admin/PlantillasAdmin";

export const metadata: Metadata = {
  title: "Plantillas de permisos | WMS Pulse",
};

export default function PlantillasPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Plantillas de permisos"
        descripcion="Armá grupos de permisos y marcas para asignarlos a un usuario de una vez."
      />
      <Suspense fallback={<TablaSkeleton tono="rose" etiqueta="Cargando plantillas" />}>
        <RequierePermiso soloAdmin titulo="Plantillas de permisos">
          <PlantillasAdmin />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
