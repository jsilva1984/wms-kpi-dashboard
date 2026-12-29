import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { HojaRuta } from "@/components/expedicion/HojaRuta";
import { HojaRutaSkeleton } from "@/components/expedicion/HojaRutaSkeleton";

export const metadata: Metadata = {
  title: "Hoja de Ruta · Expedición | WMS Pulse",
};

export default function HojaRutaPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Hoja de Ruta</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Juntá los interlocales y las guías de un local en una hoja. Al imprimirla, los interlocales quedan despachados.
        </p>
      </div>
      <Suspense fallback={<HojaRutaSkeleton />}>
        <RequierePermiso permiso="expedicion.hoja_ruta" titulo="Hoja de Ruta">
          <HojaRuta />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
