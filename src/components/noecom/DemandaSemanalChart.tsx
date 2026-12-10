"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDemandaSemanal } from "@/hooks/queries/useNoEcom";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { useMercaderia } from "@/components/noecom/MercaderiaContext";
import { GraficoSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { MarcaDot, useMarcasInfo, type MarcaInfo } from "@/components/noecom/MarcaDot";
import { entero, NUM } from "@/components/noecom/util";
import { cn } from "@/lib/utils";

const MONO_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: MONO_FONT };

type PuntoSemana = Record<string, string | number> & {
  corto: string;
  etiqueta: string;
  total: number;
  totalEtiqueta: string;
};

interface TooltipEntry {
  dataKey?: unknown;
  value?: unknown;
}

function DemandaTooltip({
  active,
  payload,
  label,
  marcas,
  etiquetas,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  label?: string | number;
  marcas: readonly MarcaInfo[];
  etiquetas: ReadonlyMap<string, string>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const todas = marcas.map((m) => {
    const entry = payload.find((p) => p.dataKey === m.id);
    const valor = typeof entry?.value === "number" ? entry.value : 0;
    return { m, valor };
  });
  const total = todas.reduce((acc, f) => acc + f.valor, 0);
  const filas = todas.filter((f) => f.valor > 0).reverse();

  return (
    <div className="min-w-[220px] rounded-lg border border-border bg-card px-3 py-2.5 shadow-lg">
      <p className="mb-1.5 text-xs font-semibold text-foreground">
        {etiquetas.get(String(label)) ?? label}
      </p>
      <ul className="flex flex-col gap-1">
        {filas.map(({ m, valor }) => (
          <li key={m.id} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <MarcaDot color={m.color} className="h-2 w-2 ring-0" />
              {m.nombre}
            </span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(valor)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex items-center justify-between border-t border-border pt-1.5 text-xs">
        <span className="font-semibold text-foreground">Total</span>
        <span className={cn(NUM, "font-bold text-blue-600 dark:text-blue-400")}>{entero(total)}</span>
      </div>
    </div>
  );
}

/**
 * "Demanda total por semana y marca" (spec §6.1): sin filtros a propósito,
 * incluye terminados; barras apiladas por marca con el total arriba.
 */
export function DemandaSemanalChart() {
  const { data, isPending, isError, error, refetch, isFetching } = useDemandaSemanal();
  const { info } = useMarcasInfo();
  const { mercaderia } = useMercaderia();

  const modelo = useMemo(() => {
    if (!data) return null;
    const semanas = semanasConDatosDe(data.filas.map((f) => f.fecha));
    const totalPorMarca = new Map<string, number>();
    for (const f of data.filas) totalPorMarca.set(f.marcaId, (totalPorMarca.get(f.marcaId) ?? 0) + f.uni);
    // Mayor a menor (la de más unidades queda abajo en la pila).
    const marcas = [...totalPorMarca.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => info(id));

    const puntos: PuntoSemana[] = semanas.map((s) => ({
      corto: `S${s.numero}`,
      etiqueta: s.label,
      total: 0,
      totalEtiqueta: "",
    }));
    for (const f of data.filas) {
      const i = semanas.findIndex((s) => f.fecha >= s.desde && f.fecha <= s.hasta);
      const p = puntos[i];
      if (!p) continue;
      const previo = p[f.marcaId];
      p[f.marcaId] = (typeof previo === "number" ? previo : 0) + f.uni;
      p.total += f.uni;
    }
    for (const p of puntos) {
      p.totalEtiqueta = entero(p.total);
      for (const m of marcas) if (p[m.id] === undefined) p[m.id] = 0;
    }
    const etiquetas = new Map(puntos.map((p) => [p.corto, p.etiqueta]));
    return { puntos, marcas, totalPorMarca, etiquetas };
  }, [data, info]);

  if (isPending) return <GraficoSkeleton />;
  if (isError || !modelo) {
    return (
      <ErrorCarga
        error={error ?? new Error("Sin datos")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar la demanda semanal"
      />
    );
  }

  const { puntos, marcas, totalPorMarca, etiquetas } = modelo;
  const ultima = marcas[marcas.length - 1];

  return (
    <section className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Demanda total por semana y marca
          </h2>
          <p className="text-sm text-muted-foreground">
            Unidades por semana (domingo a sábado), incluye pedidos terminados. No aplica los filtros
            de arriba.
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Marcas">
          {marcas.map((m) => (
            <li key={m.id} className="flex items-center gap-1.5 text-xs">
              <MarcaDot color={m.color} className="ring-0" />
              <span className="font-medium text-muted-foreground">{m.nombre}</span>
              <span className={cn(NUM, "font-semibold text-foreground")}>
                {entero(totalPorMarca.get(m.id) ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {puntos.length === 0 ? (
        <EstadoVacio
          mensaje={
            mercaderia === "insumos"
              ? "Todavía no hay insumos con fecha para armar la demanda semanal."
              : "Todavía no hay datos con fecha para armar la demanda semanal."
          }
        />
      ) : (
        <div className="mt-5 h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={puntos} margin={{ top: 24, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="corto"
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
              />
              <YAxis
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={false}
                width={56}
                tickFormatter={(v: number) => entero(v)}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={<DemandaTooltip marcas={marcas} etiquetas={etiquetas} />}
              />
              {marcas.map((m) => (
                <Bar
                  key={m.id}
                  dataKey={m.id}
                  name={m.nombre}
                  stackId="demanda"
                  fill={m.color}
                  maxBarSize={48}
                  radius={m.id === ultima?.id ? [4, 4, 0, 0] : undefined}
                  animationDuration={400}
                >
                  {m.id === ultima?.id && (
                    <LabelList
                      dataKey="totalEtiqueta"
                      position="top"
                      fill="var(--foreground)"
                      fontSize={11}
                      fontWeight={700}
                      fontFamily={MONO_FONT}
                    />
                  )}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
