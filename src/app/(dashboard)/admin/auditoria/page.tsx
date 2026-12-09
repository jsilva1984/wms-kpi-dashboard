import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { AuditoriaLista } from "@/components/admin/AuditoriaLista";

export const metadata: Metadata = {
  title: "Auditoría | WMS Pulse",
};

export default function AuditoriaPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Auditoría"
        descripcion="Historial de cambios en permisos, perfiles y marcas, del más reciente al más antiguo."
      />
      <Suspense
        fallback={<TablaSkeleton tono="violet" columnas={6} filas={8} etiqueta="Cargando auditoría" />}
      >
        <RequierePermiso soloAdmin titulo="Auditoría">
          <AuditoriaLista />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
