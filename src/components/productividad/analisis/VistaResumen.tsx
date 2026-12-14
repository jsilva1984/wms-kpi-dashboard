"use client";

import { useMemo, type ReactNode } from "react";
import { CalendarCheck, CalendarRange, Clock, Package, Users, type LucideIcon } from "lucide-react";

import {
  MEDIDAS,
  METODOS,
  fD,
  fHs,
  fJ,
  fN,
  fP,
  fPct,
  etiquetaMedida,
  etiquetaPer,
  moLabel,
  procSort,
  unidadProd,
} from "@/lib/productividad/analisis";
import { group, measureOf, prod, stats, type Estadisticas, type Grupo } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";

import { useAnalisis } from "./AnalisisContext";
import { Sparkline, TipContenido, resumenHorario, useTooltip } from "./ayudas";
import { CopiarTabla, NUM, PocasJornadas, SinJornadas, Tarjeta, estiloDivergente } from "./comunes";
import { useNavegacion } from "./navegacion";

/**
 * Resumen (port de `vResumen` del reporte): KPIs, productividad por proceso con rango típico,
 * sparkline mensual y último mes vs. antes; mapa de calor proceso × marca.
 */

type Delta = { cls: "up" | "down" | "flat"; d: number; titulo: string } | null;

type FilaProceso = {
  p: string;
  a: Grupo;
  st: Estadisticas | null;
  pr: number | null;
  spark: (number | null)[];
  delta: Delta;
};

/* ---------------- KPI ---------------- */

const TONOS = {
  blue: { borde: "border-t-blue-500", icono: "bg-blue-500/10 text-blue-600 dark:text-blue-400", barra: "bg-blue-500" },
  emerald: {
    borde: "border-t-emerald-500",
    icono: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    barra: "bg-emerald-500",
  },
  amber: { borde: "border-t-amber-500", icono: "bg-amber-500/10 text-amber-600 dark:text-amber-400", barra: "bg-amber-500" },
  violet: {
    borde: "border-t-violet-500",
    icono: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    barra: "bg-violet-500",
  },
} as const;

/** Tarjeta con el mismo lenguaje visual de `KpiCard`, con subtítulo libre y medidor opcional. */
function Kpi({
  titulo,
  valor,
  sub,
  icono: Icono,
  tono,
  medidor,
  valorChico,
}: {
  titulo: string;
  valor: ReactNode;
  sub: ReactNode;
  icono: LucideIcon;
  tono: keyof typeof TONOS;
  medidor?: number;
  valorChico?: boolean;
}) {
  const t = TONOS[tono];
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card p-4 shadow-xs transition-transform duration-150 ease-out hover:-translate-y-0.5",
        t.borde,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{titulo}</span>
        <div className={cn("rounded-lg p-1.5", t.icono)}>
          <Icono className="h-4 w-4" strokeWidth={1.75} />
        </div>
      </div>
      <div
        className={cn(
          NUM,
          "mt-2 font-bold text-foreground",
          valorChico ? "text-lg leading-8 whitespace-nowrap" : "text-3xl",
        )}
      >
        {valor}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{sub}</p>
      {medidor !== undefined && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary" aria-hidden>
          <div
            className={cn("h-full rounded-full transition-[width] duration-150 ease-out", t.barra)}
            style={{ width: `${Math.min(100, Math.max(0, medidor * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}

/* ---------------- Rango típico ---------------- */

function RangoTipico({ st }: { st: Estadisticas | null }) {
  if (!st || st.p10 == null || st.p25 == null || st.p50 == null || st.p75 == null || st.p90 == null) return null;
  const max = (st.p90 || 1) * 1.08;
  const W = 150;
  const H = 18;
  const sx = (v: number) => 2 + (W - 4) * Math.min(1, v / max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="ml-auto block">
      <line x1={sx(st.p10)} x2={sx(st.p90)} y1={9} y2={9} stroke="#8B5CF6" strokeOpacity={0.7} strokeWidth={1} />
      <line x1={sx(st.p10)} x2={sx(st.p10)} y1={5} y2={13} stroke="#8B5CF6" strokeOpacity={0.7} strokeWidth={1} />
      <line x1={sx(st.p90)} x2={sx(st.p90)} y1={5} y2={13} stroke="#8B5CF6" strokeOpacity={0.7} strokeWidth={1} />
      <rect
        x={sx(st.p25)}
        y={3}
        width={Math.max(2, sx(st.p75) - sx(st.p25))}
        height={12}
        rx={3}
        fill="#3B82F6"
        fillOpacity={0.3}
        stroke="#3B82F6"
        strokeOpacity={0.6}
      />
      <line x1={sx(st.p50)} x2={sx(st.p50)} y1={1} y2={17} stroke="#3B82F6" strokeWidth={2.5} />
    </svg>
  );
}

/* ---------------- Pastilla delta ---------------- */

function PastillaDelta({ delta }: { delta: Delta }) {
  if (!delta) return <span className="text-muted-foreground">–</span>;
  const { cls, d, titulo } = delta;
  return (
    <span
      title={titulo}
      className={cn(
        NUM,
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold",
        cls === "up" && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
        cls === "down" && "bg-rose-500/15 text-rose-700 dark:text-rose-400",
        cls === "flat" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
      )}
    >
      {cls === "up" ? "▲" : cls === "down" ? "▼" : "■"} {d > 0 ? "+" : ""}
      {fN(d * 100)}%
    </span>
  );
}

/* ---------------- Vista ---------------- */

export function VistaResumen() {
  const { sel, filtrosCalculados: F, dom, horas } = useAnalisis();
  const { ir } = useNavegacion();
  const tip = useTooltip();
  const m = F.measure;
  const per = F.per;

  const calc = useMemo(() => {
    const obs = sel.obs;
    if (!obs.length) return null;
    const all = group(obs, () => "all").get("all");
    if (!all) return null;
    const months = [...new Set(obs.map((o) => o.b.mo))].sort();
    const last = months[months.length - 1] ?? "";
    const byP = group(obs, (o) => o.b.p);
    const byPM = group(obs, (o) => o.b.p + "|" + o.b.mo);
    const byPB = group(obs, (o) => o.b.p + "|" + o.b.m);
    const byPprev = group(
      obs.filter((o) => o.b.mo < last),
      (o) => o.b.p,
    );
    const procs = [...byP.keys()].sort(procSort);
    const marcasConDatos = new Set(obs.map((o) => o.b.m));
    const brands = dom.brands.filter((b) => F.brands.has(b) && marcasConDatos.has(b));
    const filas: FilaProceso[] = procs.map((p) => {
      const a = byP.get(p) as Grupo;
      const spark = months.map((mo) => prod(byPM.get(p + "|" + mo), m));
      const la = byPM.get(p + "|" + last);
      const pa = byPprev.get(p);
      const lastV = prod(la, m);
      const prevV = prod(pa, m);
      let delta: Delta = null;
      if (lastV != null && prevV && la && pa && la.w >= 5 && pa.w >= 5) {
        const d = lastV / prevV - 1;
        const cls = Math.abs(d) < 0.03 ? "flat" : d > 0 ? "up" : "down";
        delta = {
          cls,
          d,
          titulo: `${moLabel(last)}: ${fP(lastV, per)} vs. ${fP(prevV, per)} en los meses anteriores`,
        };
      }
      return { p, a, st: stats(a), pr: prod(a, m), spark, delta };
    });
    return { all, months, last, byP, byPB, procs, brands, filas };
  }, [sel.obs, m, per, dom.brands, F.brands]);

  if (!calc) return <SinJornadas />;
  const { all, last, byP, byPB, procs, brands, filas } = calc;
  const share = sel.regDays ? all.w / sel.regDays : 0;
  const mLabel = etiquetaMedida(m);
  const U = unidadProd(per);

  return (
    <div className="flex flex-col gap-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <Kpi
          titulo="Jornadas analizadas"
          valor={fJ(all.w)}
          icono={CalendarCheck}
          tono="blue"
          medidor={share}
          sub={
            <>
              <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>{fPct(share)}</span> de{" "}
              <span className={NUM}>{fN(sel.regDays)}</span> jornadas registradas
            </>
          }
        />
        <Kpi
          titulo={m === "tot" ? "Unidades" : "Unidades " + MEDIDAS[m]}
          valor={fN(measureOf(all, m))}
          icono={Package}
          tono="emerald"
          sub="en esas jornadas"
        />
        <Kpi
          titulo="Horas productivas"
          valor={fN(all.h)}
          icono={Clock}
          tono="amber"
          sub={
            <>
              <span className={NUM}>{fHs(all.w ? all.h / all.w : null)}</span> por jornada ·{" "}
              {per === "h" ? "productividad por hora" : "cambiá a «Hora» para verla por hora"}
            </>
          }
        />
        <Kpi
          titulo="Operarios"
          valor={fN(all.ops.size)}
          icono={Users}
          tono="violet"
          sub="con al menos una jornada analizada"
        />
        <Kpi
          titulo="Período"
          valor={`${fD(F.from)} – ${fD(F.to)}`}
          valorChico
          icono={CalendarRange}
          tono="blue"
          sub={
            <>
              <span className={NUM}>{fN(all.days.size)}</span> días con actividad · {METODOS[F.method].short}
            </>
          }
        />
      </div>

      {/* Productividad por proceso */}
      <Tarjeta
        titulo="Productividad por proceso"
        hint={`${mLabel} ${etiquetaPer(per)} · tocá un proceso para ver su evolución`}
        acciones={<CopiarTabla tablaId="tRes" />}
      >
        <div className="overflow-x-auto">
          <table id="tRes" className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-border text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 text-left">Proceso</th>
                <th className="px-3 py-2">Jornadas</th>
                <th className="px-3 py-2">Operarios</th>
                <th className="px-3 py-2">Unidades</th>
                <th className="px-3 py-2">Productividad</th>
                <th className="px-3 py-2">Mediana</th>
                <th
                  className="px-3 py-2"
                  title="Caja: 50% central de las jornadas (P25–P75). Línea: mediana. Bigotes: P10–P90"
                >
                  Rango típico
                </th>
                <th className="px-3 py-2">Por mes</th>
                <th className="py-2 pl-3" title="Último mes contra el promedio de los meses anteriores">
                  {moLabel(last)} vs. antes
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r) => (
                <tr
                  key={r.p}
                  tabIndex={0}
                  title={`Ver la evolución de ${r.p}`}
                  onClick={() => ir("evolucion", { proceso: r.p })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      ir("evolucion", { proceso: r.p });
                    }
                  }}
                  className="cursor-pointer border-b border-border/60 text-right transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5 focus-visible:bg-blue-500/10 focus-visible:outline-none"
                >
                  <td className="py-2 pr-3 text-left font-semibold text-foreground">
                    {r.p}
                    <PocasJornadas w={r.a.w} />
                  </td>
                  <td className={cn(NUM, "px-3 py-2")}>{fJ(r.a.w)}</td>
                  <td className={cn(NUM, "px-3 py-2")}>{fN(r.a.ops.size)}</td>
                  <td className={cn(NUM, "px-3 py-2")}>{fN(measureOf(r.a, m))}</td>
                  <td className={cn(NUM, "px-3 py-2 text-lg font-bold text-blue-600 dark:text-blue-400")}>
                    {fP(r.pr, per)}
                  </td>
                  <td className={cn(NUM, "px-3 py-2")}>{fP(r.st?.p50, per)}</td>
                  <td
                    className="px-3 py-2"
                    data-raw={r.st ? `${fP(r.st.p25, per)}–${fP(r.st.p75, per)}` : ""}
                    aria-label={
                      r.st
                        ? `P10 ${fP(r.st.p10, per)}, P25 ${fP(r.st.p25, per)}, mediana ${fP(r.st.p50, per)}, P75 ${fP(r.st.p75, per)}, P90 ${fP(r.st.p90, per)}`
                        : undefined
                    }
                    onPointerMove={(e) => {
                      const st = r.st;
                      if (!st) return;
                      tip.mostrar(
                        e,
                        <TipContenido
                          titulo={`${r.p} · productividad diaria`}
                          filas={[
                            ["P10", fP(st.p10, per)],
                            ["P25", fP(st.p25, per)],
                            ["Mediana", fP(st.p50, per)],
                            ["P75", fP(st.p75, per)],
                            ["P90", fP(st.p90, per)],
                          ]}
                        />,
                      );
                    }}
                    onPointerLeave={tip.ocultar}
                  >
                    <RangoTipico st={r.st} />
                  </td>
                  <td className="px-3 py-2" data-raw="">
                    <Sparkline vals={r.spark} />
                  </td>
                  <td className="py-2 pl-3">
                    <PastillaDelta delta={r.delta} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {per === "h"
            ? `Productividad = ${mLabel} ÷ horas productivas (jornadas × horas del horario de cada día: ${resumenHorario(horas)}).`
            : `Productividad = ${mLabel} ÷ jornadas-persona del período (redondeado hacia arriba, como en el reporte).`}{" "}
          Rango típico: P25–P75 de la productividad de cada jornada.
        </p>
      </Tarjeta>

      {/* Proceso por marca */}
      {brands.length > 1 && (
        <Tarjeta
          titulo="Proceso por marca"
          hint={`${U} · el color compara cada marca con el promedio del proceso`}
          acciones={<CopiarTabla tablaId="tPB" />}
        >
          <div className="overflow-x-auto">
            <table id="tPB" className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 text-left">Proceso</th>
                  {brands.map((b) => (
                    <th key={b} className="px-3 py-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: dom.brandColor[b] ?? "#3B82F6" }}
                        />
                        {b}
                      </span>
                    </th>
                  ))}
                  <th className="py-2 pl-3">Todas</th>
                </tr>
              </thead>
              <tbody>
                {procs.map((p) => {
                  const avg = prod(byP.get(p), m);
                  return (
                    <tr key={p} className="border-b border-border/60 text-right last:border-b-0">
                      <td className="py-2 pr-3 text-left font-semibold text-foreground">{p}</td>
                      {brands.map((b) => {
                        const a = byPB.get(p + "|" + b);
                        const pv = prod(a, m);
                        return (
                          <td
                            key={b}
                            className={cn(NUM, "px-3 py-2 text-foreground")}
                            style={estiloDivergente(pv, avg)}
                            onPointerMove={(e) =>
                              tip.mostrar(
                                e,
                                <TipContenido
                                  titulo={`${p} · ${b}`}
                                  filas={[
                                    ["Productividad", fP(pv, per)],
                                    ["Jornadas", a ? fJ(a.w) : "0"],
                                    ["Operarios", a ? fN(a.ops.size) : "0"],
                                  ]}
                                />,
                              )
                            }
                            onPointerLeave={tip.ocultar}
                          >
                            {fP(pv, per)}
                          </td>
                        );
                      })}
                      <td className={cn(NUM, "py-2 pl-3 text-base font-bold text-blue-600 dark:text-blue-400")}>
                        {fP(avg, per)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
      {tip.nodo}
    </div>
  );
}
