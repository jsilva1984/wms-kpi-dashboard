import type { Metadata } from "next";
import { Suspense } from "react";
import { RequiereCuentaActiva } from "@/components/auth/RequiereCuentaActiva";
import { ExecutiveOverview } from "@/components/dashboard/ExecutiveOverview";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Resumen Ejecutivo | WMS Pulse",
};

export default function OverviewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RequiereCuentaActiva>
        <ExecutiveOverview />
      </RequiereCuentaActiva>
    </Suspense>
  );
}
