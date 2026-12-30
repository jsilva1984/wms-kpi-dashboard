import type { Metadata } from "next";
import { Suspense } from "react";

import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoCelular } from "@/components/celular/EncabezadoCelular";
import { ControlSkeleton } from "@/components/expedicion/control/ControlSkeleton";
import { HandheldPackHold } from "@/components/pack-hold/handheld/HandheldPackHold";

export const metadata: Metadata = {
  title: "Handheld · Pack and Hold | WMS Pulse",
};

export default function HandheldPage() {
  return (
    <>
      <EncabezadoCelular titulo="Pack and Hold" />
      <Suspense fallback={<ControlSkeleton />}>
        <RequierePermiso permiso="pack_hold.handheld" titulo="Pack and Hold">
          <HandheldPackHold />
        </RequierePermiso>
      </Suspense>
    </>
  );
}
