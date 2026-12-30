import type { Metadata } from "next";
import { Suspense } from "react";

import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoCelular } from "@/components/celular/EncabezadoCelular";
import { ControlBultos } from "@/components/expedicion/control/ControlBultos";
import { ControlSkeleton } from "@/components/expedicion/control/ControlSkeleton";

export const metadata: Metadata = {
  title: "Control de bultos · Expedición | WMS Pulse",
};

export default function ControlBultosPage() {
  return (
    <>
      <EncabezadoCelular titulo="Control de bultos" />
      <Suspense fallback={<ControlSkeleton />}>
        <RequierePermiso permiso="expedicion.control_bultos" titulo="Control de bultos">
          <ControlBultos />
        </RequierePermiso>
      </Suspense>
    </>
  );
}
