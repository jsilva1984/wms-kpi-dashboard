"use client";

import { ListChecks, PrinterCheck } from "lucide-react";
import { NUM } from "@/components/expedicion/comunes";
import { GuiasSkeleton } from "@/components/expedicion/GuiasSkeleton";
import { DistintivoAutomatico, TablaGuias } from "@/components/expedicion/TablaGuias";
import { useImprimirGuias } from "@/components/expedicion/useImprimirGuias";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useGuias } from "@/hooks/queries/useGuias";
import { fmtEntero } from "@/lib/format";
import { MAX_IMPRESAS } from "@/schemas/expedicion/guias";

export function GuiasImpresas() {
  const query = useGuias("impresas");
  const impresion = useImprimirGuias({ reimpresion: true });

  const { data } = query;
  if (query.isPending) return <GuiasSkeleton kpis={2} />;
  if (!data) {
    return (
      <ErrorCarga
        error={query.error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void query.refetch()}
        reintentando={query.isFetching}
        titulo="No se pudieron cargar las guías impresas"
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga error={query.error} onReintentar={() => void query.refetch()} reintentando={query.isFetching} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Se muestran las últimas <span className={NUM}>{fmtEntero.format(MAX_IMPRESAS)}</span>, la más reciente primero.
        </p>
        <DistintivoAutomatico impresion={impresion} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard
          title="Impresas hoy"
          value={fmtEntero.format(data.impresasHoy)}
          unit="guías"
          icon={PrinterCheck}
          status="optimal"
        />
        <KpiCard title="En la lista" value={fmtEntero.format(data.guias.length)} unit="guías" icon={ListChecks} />
      </div>

      <TablaGuias
        guias={data.guias}
        vista="impresas"
        impresion={impresion}
        mensajeVacio={
          data.actualizadoEn
            ? "Todavía no se imprimió ninguna guía."
            : "Todavía no se leyeron las guías del WMS. Actualizalas desde Para imprimir."
        }
      />
    </div>
  );
}
