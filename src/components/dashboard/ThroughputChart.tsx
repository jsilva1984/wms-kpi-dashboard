"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HourlyThroughputPoint } from "@/schemas/wms/overview";

const numberFmt = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
const MONO_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: MONO_FONT };

const SERIES = [
  { key: "picked", label: "Pickeado", color: "var(--chart-1)" },
  { key: "shipped", label: "Despachado", color: "var(--chart-2)" },
] as const satisfies ReadonlyArray<{
  key: keyof Omit<HourlyThroughputPoint, "hour">;
  label: string;
  color: string;
}>;

interface TooltipEntry {
  dataKey?: unknown;
  value?: unknown;
}

interface ThroughputTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  label?: string | number;
}

function ThroughputTooltip({ active, payload, label }: ThroughputTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="min-w-[160px] rounded-lg border border-border bg-card px-3 py-2.5 shadow-lg">
      <p className="mb-1.5 font-mono text-xs font-semibold tabular-nums tracking-tight text-foreground">
        {label}
      </p>
      <ul className="flex flex-col gap-1">
        {SERIES.map((s) => {
          const entry = payload.find((p) => p.dataKey === s.key);
          const value = typeof entry?.value === "number" ? entry.value : 0;
          return (
            <li key={s.key} className="flex items-center justify-between gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className="font-mono font-semibold tabular-nums tracking-tight text-foreground">
                {numberFmt.format(value)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface ThroughputChartProps {
  data: HourlyThroughputPoint[];
}

export function ThroughputChart({ data }: ThroughputChartProps) {
  const totals = {
    picked: data.reduce((acc, p) => acc + p.picked, 0),
    shipped: data.reduce((acc, p) => acc + p.shipped, 0),
  };

  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Flujo horario</h2>
          <p className="text-sm text-muted-foreground">
            Unidades pickeadas vs despachadas por hora (turno actual)
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-4">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              <span className="font-medium text-muted-foreground">{s.label}</span>
              <span className="font-mono font-semibold tabular-nums tracking-tight text-foreground">
                {numberFmt.format(totals[s.key])}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }} barGap={4}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="hour"
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={48}
              tickFormatter={(v: number) => numberFmt.format(v)}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              content={<ThroughputTooltip />}
            />
            {SERIES.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                animationDuration={400}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
