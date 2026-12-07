"use client";

import {
  AlertTriangle,
  PackageCheck,
  RefreshCw,
  Target,
  Timer,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { KpiCard } from "@/components/kpis/KpiCard";
import { OverviewSkeleton } from "@/components/dashboard/OverviewSkeleton";
import { ThroughputChart } from "@/components/dashboard/ThroughputChart";
import { useOverview } from "@/hooks/queries/useOverview";
import type { OverviewKpi, OverviewKpiId } from "@/schemas/wms/overview";
import { cn } from "@/lib/utils";

const KPI_ICONS: Record<OverviewKpiId, LucideIcon> = {
  orders_shipped: PackageCheck,
  picking_productivity: Zap,
  inventory_accuracy: Target,
  dock_to_stock: Timer,
};

const fmtDecimal = new Intl.NumberFormat("es-CL", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const fmtInteger = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
const fmtTime = new Intl.DateTimeFormat("es-CL", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function formatKpiValue(kpi: OverviewKpi): string {
  return kpi.unit === "%" || kpi.unit === "h"
    ? fmtDecimal.format(kpi.value)
    : fmtInteger.format(kpi.value);
}

function RefreshButton({ onClick, spinning }: { onClick: () => void; spinning: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={spinning}
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 text-sm font-semibold text-blue-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70 dark:text-blue-300"
    >
      <RefreshCw className={cn("h-4 w-4", spinning && "animate-spin")} strokeWidth={1.75} />
      Actualizar
    </button>
  );
}

export function ExecutiveOverview() {
  const { data, isPending, isError, error, refetch, isFetching } = useOverview();

  if (isPending) return <OverviewSkeleton />;

  if (isError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-4 rounded-xl border border-rose-500/40 bg-rose-500/5 p-6 sm:flex-row sm:items-center"
      >
        <div className="rounded-lg bg-rose-500/15 p-2.5 text-rose-600 dark:text-rose-400">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="flex-1">
          <h1 className="text-base font-semibold text-foreground">
            No se pudo cargar el Resumen Ejecutivo
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {error.message || "Error de comunicación con el WMS."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-rose-500 px-4 text-sm font-semibold text-white transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-70"
        >
          <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} strokeWidth={1.75} />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Resumen Ejecutivo</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Bodega{" "}
            <span className="font-mono font-semibold tabular-nums tracking-tight text-blue-600 dark:text-blue-400">
              {data.warehouseId}
            </span>{" "}
            · Actualizado a las{" "}
            <time
              dateTime={data.generatedAt}
              className="font-mono font-semibold tabular-nums tracking-tight text-foreground"
            >
              {fmtTime.format(new Date(data.generatedAt))}
            </time>
          </p>
        </div>
        <RefreshButton onClick={() => void refetch()} spinning={isFetching} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((kpi) => (
          <KpiCard
            key={kpi.id}
            title={kpi.label}
            value={formatKpiValue(kpi)}
            unit={kpi.unit}
            delta={kpi.deltaPct}
            status={kpi.status}
            targetProgress={kpi.targetProgress}
            icon={KPI_ICONS[kpi.id]}
          />
        ))}
      </div>

      <ThroughputChart data={data.hourlyThroughput} />
    </div>
  );
}
