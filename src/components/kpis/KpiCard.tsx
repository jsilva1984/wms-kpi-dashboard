"use client";

import { ArrowDownRight, ArrowUpRight, Minus, LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** `trend` (violeta #8B5CF6): tendencias / estados intermedios, sin connotación de alerta. */
export type KpiStatus = "optimal" | "warning" | "critical" | "neutral" | "trend";

interface KpiCardProps {
  title: string;
  value: string | number;
  unit?: string;
  delta?: number;
  deltaLabel?: string;
  status?: KpiStatus;
  icon?: LucideIcon;
  targetProgress?: number; // 0 a 100
  /** Dato secundario (p. ej. "1.234 pedidos"); se muestra en mono si no hay `delta`. */
  detalle?: string;
}

const statusConfig: Record<
  KpiStatus,
  { borderTop: string; badge: string; bar: string; iconBg: string }
> = {
  optimal: {
    borderTop: "border-t-emerald-500",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    bar: "bg-emerald-500",
    iconBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  warning: {
    borderTop: "border-t-amber-500",
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    bar: "bg-amber-500",
    iconBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  critical: {
    borderTop: "border-t-rose-500",
    badge: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    bar: "bg-rose-500",
    iconBg: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  neutral: {
    borderTop: "border-t-blue-500",
    badge: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
    bar: "bg-blue-500",
    iconBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  trend: {
    borderTop: "border-t-violet-500",
    badge: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    bar: "bg-violet-500",
    iconBg: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
};

export function KpiCard({
  title,
  value,
  unit,
  delta,
  deltaLabel = "vs ayer",
  status = "neutral",
  icon: Icon,
  targetProgress,
  detalle,
}: KpiCardProps) {
  const styles = statusConfig[status];

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs transition-transform duration-150 ease-out hover:-translate-y-0.5",
        styles.borderTop
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          {title}
        </span>
        {Icon && (
          <div className={cn("rounded-lg p-2", styles.iconBg)}>
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-foreground">
          {value}
        </span>
        {unit && (
          <span className="text-sm font-medium text-muted-foreground">
            {unit}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        {delta !== undefined ? (
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
                styles.badge
              )}
            >
              {delta > 0 ? (
                <ArrowUpRight className="h-3.5 w-3.5" />
              ) : delta < 0 ? (
                <ArrowDownRight className="h-3.5 w-3.5" />
              ) : (
                <Minus className="h-3.5 w-3.5" />
              )}
              {delta > 0 ? `+${delta}%` : `${delta}%`}
            </span>
            <span className="text-xs text-muted-foreground">{deltaLabel}</span>
          </div>
        ) : detalle !== undefined ? (
          <span className="font-mono text-xs font-medium tabular-nums tracking-tight text-muted-foreground">
            {detalle}
          </span>
        ) : (
          <span />
        )}

        {targetProgress !== undefined && (
          <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
            Meta: {targetProgress}%
          </span>
        )}
      </div>

      {targetProgress !== undefined && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={cn("h-full rounded-full transition-all duration-300", styles.bar)}
            style={{ width: `${Math.min(100, Math.max(0, targetProgress))}%` }}
          />
        </div>
      )}
    </div>
  );
}
