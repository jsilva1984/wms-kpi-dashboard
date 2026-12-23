import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { CicloPedido } from "@/components/ciclo/CicloPedido";
import { CicloConBarraSkeleton } from "@/components/ciclo/CicloSkeletons";
import { ActualizarSimpleBarra } from "@/components/ingesta/ActualizarSimpleBarra";
import { CICLO_API } from "@/schemas/ciclo/ciclo";

export const metadata: Metadata = {
  title: "Ciclo del pedido | WMS Pulse",
};

export default function CicloPedidoPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Ciclo del pedido</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cada pedido por tienda, de punta a punta: ingreso, planificación, picking, separación, pre despacho y
          despacho en guía.
        </p>
      </div>
      <Suspense fallback={<CicloConBarraSkeleton />}>
        <RequierePermiso permiso="ciclo.ver" titulo="Ciclo del pedido">
          <div className="flex flex-col gap-6">
            <ActualizarSimpleBarra
              modulo="ciclo"
              endpoint={CICLO_API.actualizar}
              descripcion="Lee pedidos, olas, guías y cajas (1 a 4 min; solo lo nuevo)."
            />
            <CicloPedido />
          </div>
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
