"use client";

import { ErrorCarga } from "@/components/noecom/Estados";
import { ListaPlanes } from "@/components/predespacho/ListaPlanes";
import { NuevoPlan } from "@/components/predespacho/NuevoPlan";
import { PlanesEjecutados } from "@/components/predespacho/PlanesEjecutados";
import { PredespachoSkeleton } from "@/components/predespacho/PredespachoSkeleton";
import { useEjecutandoPredespacho, usePredespacho } from "@/hooks/queries/usePredespacho";
import { useSesion } from "@/hooks/queries/useSesion";
import { puede } from "@/lib/auth/permisos";

/** Status Remanentes › Predespacho: planes de contenedores preparados → local destino. */
export function PredespachoRem() {
  const { data, isPending, isError, error, refetch, isFetching } = usePredespacho();
  const { data: sesion } = useSesion();
  const ejecutando = useEjecutandoPredespacho();
  // La vista no trae este flag: crear/eliminar planes es remanentes.predespacho (el servidor lo vuelve a chequear).
  const puedeCrear = sesion ? puede(sesion, "remanentes.predespacho") : false;

  if (isPending) return <PredespachoSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Predespacho"
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {isError && <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />}
      {puedeCrear && <NuevoPlan deshabilitado={ejecutando} />}
      <ListaPlanes pendientes={data.pendientes} puedeEjecutar={data.puedeEjecutar} puedeCrear={puedeCrear} />
      <PlanesEjecutados ejecutados={data.ejecutados} />
    </div>
  );
}
