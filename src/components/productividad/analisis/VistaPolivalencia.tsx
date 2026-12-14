"use client";

import { useMemo, useState, type CSSProperties, type PointerEvent } from "react";

import { useAnalisis } from "@/components/productividad/analisis/AnalisisContext";
import {
  CopiarTabla,
  NUM,
  Segmentado,
  SinJornadas,
  Tarjeta,
  estiloDivergente,
} from "@/components/productividad/analisis/comunes";
import { fJ, fP, procSort } from "@/lib/productividad/analisis";
import { group, prod } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";

/**
 * Vista "Polivalencia" (port de `vPolivalencia` del reporte): matriz operario × proceso con los
 * días trabajados (todas las filas, sin importar dedicación) o el índice de productividad
 * (jornadas analizadas, 100 = promedio del equipo).
 */

type Modo = "dias" | "idx";

const OPCIONES_MODO: readonly (readonly [Modo, string])[] = [
  ["dias", "Días trabajados"],
  ["idx", "Índice de productividad"],
];
const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const CAMPO =
  "h-8 w-24 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30";

/** Escala secuencial azul de 7 escalones (los 3 últimos, sólidos y con texto blanco). */
const SEQ: readonly string[] = [
  "color-mix(in srgb, #3B82F6 12%, transparent)",
  "color-mix(in srgb, #3B82F6 24%, transparent)",
  "color-mix(in srgb, #3B82F6 38%, transparent)",
  "color-mix(in srgb, #3B82F6 54%, transparent)",
  "#3B82F6",
  "#2563EB",
  "#1E40AF",
];

type Operario = { k: string; n: string; d: number; np: number };
type Tip = { x: number; y: number; k: string; p: string };

export function VistaPolivalencia() {
  const { base, sel, names, filtrosCalculados: F } = useAnalisis();
  const m = F.measure;
  const per = F.per;

  const [modo, setModo] = useState<Modo>("dias");
  const [minD, setMinD] = useState(10);
  const [tip, setTip] = useState<Tip | null>(null);

  // Días trabajados por operario × proceso: todas las filas del período (sin importar dedicación).
  const { days, tot, procs, maxD } = useMemo(() => {
    const days = new Map<string, Set<string>>();
    const tot = new Map<string, Set<string>>();
    const procSet = new Set<string>();
    for (const b of base) {
      if (F.from && b.d < F.from) continue;
      if (F.to && b.d > F.to) continue;
      if (!F.brands.has(b.m) || !F.procs.has(b.p) || !F.tipos.has(b.tipo) || F.exWeeks.has(b.wk) || F.exOps.has(b.k))
        continue;
      const k = b.k + "|" + b.p;
      let s = days.get(k);
      if (!s) {
        s = new Set();
        days.set(k, s);
      }
      s.add(b.d);
      let t = tot.get(b.k);
      if (!t) {
        t = new Set();
        tot.set(b.k, t);
      }
      t.add(b.d);
      procSet.add(b.p);
    }
    let maxD = 0;
    for (const s of days.values()) if (s.size > maxD) maxD = s.size;
    return { days, tot, procs: [...procSet].sort(procSort), maxD };
  }, [base, F]);

  const gOP = useMemo(() => group(sel.obs, (o) => o.b.k + "|" + o.b.p), [sel.obs]);
  const gP = useMemo(() => group(sel.obs, (o) => o.b.p), [sel.obs]);

  const minProcDias = Math.max(1, Math.min(3, minD));
  const ops = useMemo<Operario[]>(
    () =>
      [...tot.entries()]
        .filter(([, s]) => s.size >= minD)
        .map(([k, s]) => ({
          k,
          n: names.get(k) ?? k,
          d: s.size,
          np: procs.filter((p) => (days.get(k + "|" + p)?.size ?? 0) >= minProcDias).length,
        }))
        .sort((a, b) => b.d - a.d),
    [tot, minD, names, procs, days, minProcDias],
  );

  // Cuerpo memoizado: mover el tooltip no vuelve a renderizar la matriz.
  const cuerpo = useMemo(() => {
    const celda = (op: Operario, p: string) => {
      const d = days.get(op.k + "|" + p)?.size ?? 0;
      const clsBase = "border border-border/40 px-1.5 py-1 text-center";
      if (modo === "dias") {
        if (!d) return <td key={p} className={clsBase} />;
        const step = Math.min(6, Math.floor(Math.sqrt(d / maxD) * 7));
        const estilo: CSSProperties = { backgroundColor: SEQ[step] };
        return (
          <td
            key={p}
            data-k={op.k}
            data-p={p}
            className={cn(clsBase, NUM, step >= 4 ? "font-semibold text-white" : "text-foreground")}
            style={estilo}
          >
            {d}
          </td>
        );
      }
      const a = gOP.get(op.k + "|" + p);
      const tp = prod(gP.get(p), m);
      const pr = prod(a, m);
      if (!a || !tp || pr == null) {
        return (
          <td
            key={p}
            data-k={d ? op.k : undefined}
            data-p={d ? p : undefined}
            className={cn(clsBase, "text-muted-foreground")}
          >
            {d ? "·" : ""}
          </td>
        );
      }
      const idx = (pr / tp) * 100;
      return (
        <td
          key={p}
          data-k={op.k}
          data-p={p}
          className={cn(clsBase, NUM, "font-medium text-foreground")}
          style={estiloDivergente(idx, 100)}
        >
          {NF.format(Math.round(idx))}
        </td>
      );
    };
    return (
      <tbody>
        {ops.map((op) => (
          <tr key={op.k} className="transition-colors duration-150 ease-out hover:bg-blue-500/5">
            <td className="sticky left-0 z-10 border border-border/40 bg-card px-2 py-1 text-left font-medium whitespace-nowrap text-foreground">
              {op.n}
            </td>
            <td className={cn(NUM, "border border-border/40 px-2 py-1 text-right")}>{op.d}</td>
            <td className={cn(NUM, "border border-border/40 px-2 py-1 text-right text-violet-600 dark:text-violet-400")}>
              {op.np}
            </td>
            {procs.map((p) => celda(op, p))}
          </tr>
        ))}
      </tbody>
    );
  }, [ops, procs, days, modo, maxD, gOP, gP, m]);

  if (!tot.size) return <SinJornadas />;

  const onMover = (e: PointerEvent<HTMLTableElement>) => {
    const td = (e.target as HTMLElement).closest("td[data-k]");
    if (!(td instanceof HTMLElement) || !td.dataset.k || !td.dataset.p) {
      if (tip) setTip(null);
      return;
    }
    setTip({ x: e.clientX, y: e.clientY, k: td.dataset.k, p: td.dataset.p });
  };

  const tipA = tip ? gOP.get(tip.k + "|" + tip.p) : undefined;
  const tipD = tip ? (days.get(tip.k + "|" + tip.p)?.size ?? 0) : 0;

  return (
    <Tarjeta
      titulo="Matriz de polivalencia"
      hint={
        modo === "dias"
          ? "días en que cada operario trabajó en cada proceso"
          : "índice de productividad (100 = promedio del equipo) en jornadas analizadas"
      }
      acciones={<CopiarTabla tablaId="tPoli" />}
    >
      <div className="mb-3 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Mostrar</span>
          <Segmentado ariaLabel="Mostrar" opciones={OPCIONES_MODO} valor={modo} onChange={setModo} />
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Mínimo de días trabajados
          <input
            type="number"
            min={1}
            className={cn(CAMPO, NUM)}
            value={minD}
            onChange={(e) => setMinD(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <div className="ml-auto flex items-center gap-3 self-center text-xs text-muted-foreground">
          <span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{ops.length}</span> operarios
          </span>
          {modo === "idx" ? (
            <span className="inline-flex items-center gap-2">
              <i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#3B82F6]" /> arriba del promedio
              <i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F43F5E]" /> abajo · «·» trabajó el proceso pero
              sin jornadas analizadas
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              menos días
              <span className="inline-flex">
                {SEQ.map((c) => (
                  <i key={c} className="inline-block h-2.5 w-3" style={{ backgroundColor: c }} />
                ))}
              </span>
              más días
            </span>
          )}
        </div>
      </div>

      <div className="max-h-[70vh] overflow-auto rounded-lg border border-border">
        <table
          id="tPoli"
          className="w-full border-collapse text-sm"
          onPointerMove={onMover}
          onPointerLeave={() => setTip(null)}
        >
          <thead className="sticky top-0 z-20 bg-card text-xs text-muted-foreground">
            <tr>
              <th className="sticky left-0 z-30 border border-border/40 bg-card px-2 py-2 text-left font-medium">
                Operario
              </th>
              <th className="border border-border/40 px-2 py-2 text-right font-medium">Días</th>
              <th
                className="border border-border/40 px-2 py-2 text-right font-medium"
                title={`Procesos con al menos ${minProcDias} días`}
              >
                Procesos
              </th>
              {procs.map((p) => (
                <th
                  key={p}
                  className="min-w-[62px] border border-border/40 px-1.5 py-2 text-center text-[11px] font-medium whitespace-normal"
                >
                  {p}
                </th>
              ))}
            </tr>
          </thead>
          {cuerpo}
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Días trabajados: todos los días con movimientos en el proceso, sin importar la dedicación. Índice: productividad
        del operario en el proceso ÷ la del equipo × 100, solo con jornadas analizadas.
      </p>

      {tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 min-w-[220px] rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
        >
          <p className="mb-1.5 font-semibold text-foreground">
            {names.get(tip.k) ?? tip.k} · <span className="text-blue-600 dark:text-blue-400">{tip.p}</span>
          </p>
          <FilaTip etiqueta="Días trabajados" valor={String(tipD)} />
          <FilaTip etiqueta="Jornadas analizadas" valor={tipA ? fJ(tipA.w) : "0"} />
          <FilaTip etiqueta="Productividad" valor={tipA ? fP(prod(tipA, m), per) : "–"} />
          <FilaTip etiqueta="Equipo" valor={fP(prod(gP.get(tip.p), m), per)} />
        </div>
      )}
    </Tarjeta>
  );
}

function FilaTip({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted-foreground">{etiqueta}</span>
      <b className={cn(NUM, "text-foreground")}>{valor}</b>
    </div>
  );
}
