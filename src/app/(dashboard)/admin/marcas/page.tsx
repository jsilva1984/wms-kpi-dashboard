import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { MarcasAdmin } from "@/components/admin/MarcasAdmin";

export const metadata: Metadata = {
  title: "Marcas | WMS Pulse",
};

export default function MarcasPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Marcas"
        descripcion="Sellers del WMS: nombre visible, razón social exacta, seller ID y color."
      />
      <Suspense fallback={<TablaSkeleton tono="rose" columnas={6} etiqueta="Cargando marcas" />}>
        <RequierePermiso soloAdmin titulo="Marcas">
          <MarcasAdmin />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
