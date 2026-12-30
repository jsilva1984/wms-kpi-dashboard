import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RequiereCuentaActiva } from "@/components/auth/RequiereCuentaActiva";
import { ExecutiveOverview } from "@/components/dashboard/ExecutiveOverview";
import { unicaPantallaCelular } from "@/lib/auth/permisos";
import { getSesion } from "@/lib/auth/sesion";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Resumen Ejecutivo | WMS Pulse",
};

/** Quien solo controla bultos trabaja desde el celular: va directo a esa pantalla, que no tiene menú. */
async function DerivarAlCelular({ children }: { children: React.ReactNode }) {
  const sesion = await getSesion();
  const celular = sesion && unicaPantallaCelular(sesion);
  if (celular) redirect(celular);
  return <>{children}</>;
}

export default function OverviewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <DerivarAlCelular>
        <RequiereCuentaActiva>
          <ExecutiveOverview />
        </RequiereCuentaActiva>
      </DerivarAlCelular>
    </Suspense>
  );
}
