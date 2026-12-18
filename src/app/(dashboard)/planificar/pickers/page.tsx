import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { AsignarPickers } from "@/components/planificar/pickers/AsignarPickers";
import { PickersSkeleton } from "@/components/planificar/pickers/PickersSkeleton";

export const metadata: Metadata = {
  title: "Asignar pickers · Planeamiento | WMS Pulse",
};

export default function AsignarPickersPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Asignar pickers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Después de Planificar pedidos: a cada ola No Ecom pendiente se le guarda la agrupación y la cantidad de pickers en el
          WMS, por endpoint y con tu usuario.
        </p>
      </div>
      <Suspense fallback={<PickersSkeleton />}>
        {/* Ver con `noecom.planificar`; el botón de asignar lo habilita `puedeAsignar` de la respuesta. */}
        <RequierePermiso permiso="noecom.planificar" titulo="Asignar pickers">
          <AsignarPickers />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
