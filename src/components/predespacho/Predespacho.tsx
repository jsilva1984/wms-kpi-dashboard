"use client";

import { ErrorCarga } from "@/components/noecom/Estados";
import { ListaPlanes } from "@/components/predespacho/ListaPlanes";
import { NuevoPlan } from "@/components/predespacho/NuevoPlan";
import { PlanesEjecutados } from "@/components/predespacho/PlanesEjecutados";
import { PredespachoSkeleton } from "@/components/predespacho/PredespachoSkeleton";
import { useEjecutandoPredespacho, usePredespacho } from "@/hooks/queries/usePredespacho";
import { useSesion } from "@/hooks/queries/useSesion";
import { puede } from "@/lib/auth/permisos";
import type { Permiso } from "@/schemas/auth/permisos";
import type { OrigenPredespacho } from "@/schemas/predespacho/predespacho";

/** Permiso para crear / eliminar planes de cada origen (ejecutar viene en la vista: `puedeEjecutar`). */
export const PERMISO_CREAR_PREDESPACHO: Record<OrigenPredespacho, Permiso> = {
  remanentes: "remanentes.predespacho",
  despacho: "despacho.predespacho",
};

/** Predespacho de un origen: nuevo plan + pendientes (ejecución) + ejecutados. */
export function Predespacho({ origen }: { origen: OrigenPredespacho }) {
  const { data, isPending, isError, error, refetch, isFetching } = usePredespacho(origen);
  const { data: sesion } = useSesion();
  const ejecutando = useEjecutandoPredespacho();
  // La vista no trae este flag: crear/eliminar planes es `${origen}.predespacho` (el servidor lo vuelve a chequear).
  const puedeCrear = sesion ? puede(sesion, PERMISO_CREAR_PREDESPACHO[origen]) : false;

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
      {puedeCrear && <NuevoPlan origen={origen} deshabilitado={ejecutando} />}
      <ListaPlanes
        origen={origen}
        pendientes={data.pendientes}
        puedeEjecutar={data.puedeEjecutar}
        puedeCrear={puedeCrear}
      />
      <PlanesEjecutados ejecutados={data.ejecutados} />
    </div>
  );
}

/** Status Remanentes › Predespacho: planes de contenedores preparados → local destino. */
export function PredespachoRem() {
  return <Predespacho origen="remanentes" />;
}

/** Pendiente de Despacho › Predespacho: contenedores ya preparados con su local → remitos en el WMS. */
export function PredespachoDespacho() {
  return <Predespacho origen="despacho" />;
}
