import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { TraspasoExpedicion } from "@/components/admin/TraspasoExpedicion";

export const metadata: Metadata = {
  title: "Traspaso de Expedición | WMS Pulse",
};

export default function TraspasoExpedicionPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Traspaso de Expedición"
        descripcion="Pasa al tablero los interlocales, hojas de ruta, guías y controles del Panel. Se hace una sola vez."
      />
      <Suspense fallback={<TablaSkeleton filas={9} columnas={4} etiqueta="Cargando el traspaso" />}>
        <RequierePermiso soloAdmin titulo="Traspaso de Expedición">
          <TraspasoExpedicion />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
