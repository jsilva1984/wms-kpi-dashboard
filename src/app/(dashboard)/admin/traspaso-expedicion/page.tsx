import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { TraspasoExpedicion } from "@/components/admin/TraspasoExpedicion";
import { TraspasoPackHold } from "@/components/admin/TraspasoPackHold";

export const metadata: Metadata = {
  title: "Traspaso del Panel | WMS Pulse",
};

export default function TraspasoExpedicionPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Traspaso del Panel"
        descripcion="Pasa al tablero los datos del Panel. Se hace una sola vez."
      />
      <Suspense fallback={<TablaSkeleton filas={9} columnas={4} etiqueta="Cargando el traspaso" />}>
        <RequierePermiso soloAdmin titulo="Traspaso del Panel">
          <div className="flex flex-col gap-10">
            <section aria-labelledby="traspaso-expedicion" className="flex flex-col gap-4">
              <div>
                <h2 id="traspaso-expedicion" className="text-lg font-semibold tracking-tight text-foreground">
                  Expedición
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">Interlocales, hojas de ruta, guías y controles.</p>
              </div>
              <TraspasoExpedicion />
            </section>
            <TraspasoPackHold />
          </div>
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
