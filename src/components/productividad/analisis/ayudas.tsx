"use client";

import { useCallback, useState, type PointerEvent, type ReactNode } from "react";

import { fHs } from "@/lib/productividad/analisis";
import { cn } from "@/lib/utils";

import { NUM } from "./comunes";

/**
 * Ayudas de Resumen, Evolución y la barra de filtros: tooltip flotante (posición fija, para
 * que no lo recorten las tablas con scroll), resumen del horario y sparkline.
 */

/* ---------------- Tooltip flotante ---------------- */

type EstadoTip = { x: number; y: number; contenido: ReactNode };

export function useTooltip() {
  const [tip, setTip] = useState<EstadoTip | null>(null);
  const mostrar = useCallback((e: PointerEvent, contenido: ReactNode) => {
    setTip({ x: e.clientX, y: e.clientY, contenido });
  }, []);
  const ocultar = useCallback(() => setTip(null), []);
  const nodo = tip ? <TooltipFlotante {...tip} /> : null;
  return { mostrar, ocultar, nodo };
}

function TooltipFlotante({ x, y, contenido }: EstadoTip) {
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const izq = x > vw * 0.65;
  const arriba = y > vh * 0.7;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 min-w-[180px] rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg"
      style={{
        left: x,
        top: y,
        transform: `translate(${izq ? "calc(-100% - 14px)" : "14px"}, ${arriba ? "calc(-100% - 14px)" : "14px"})`,
      }}
    >
      {contenido}
    </div>
  );
}

/** Título + filas "etiqueta · valor" para el contenido de un tooltip. */
export function TipContenido({
  titulo,
  filas,
}: {
  titulo: ReactNode;
  filas: readonly (readonly [ReactNode, ReactNode])[];
}) {
  return (
    <>
      <p className="mb-1.5 font-semibold text-foreground">{titulo}</p>
      <ul className="flex flex-col gap-0.5">
        {filas.map(([l, v], i) => (
          <li key={i} className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">{l}</span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{v}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------------- Horario ---------------- */

/** "8 h lun–vie · 5 h sáb" o "7,5 h promedio lun–vie" (como `schedSummary` del reporte). */
export function resumenHorario(horas: readonly number[]): string {
  const wk = [1, 2, 3, 4, 5].map((i) => horas[i] ?? 0);
  const primero = wk[0] ?? 0;
  const iguales = wk.every((x) => Math.abs(x - primero) < 1e-6);
  return iguales
    ? `${fHs(primero)} lun–vie · ${fHs(horas[6] ?? 0)} sáb`
    : `${fHs(wk.reduce((a, b) => a + b, 0) / 5)} promedio lun–vie`;
}

/* ---------------- Sparkline ---------------- */

export function Sparkline({ vals, color = "#3B82F6" }: { vals: readonly (number | null)[]; color?: string }) {
  const W = 120;
  const H = 30;
  const n = vals.length;
  const mx = Math.max(0, ...vals.filter((v): v is number => v != null)) || 1;
  const x = (i: number) => (n <= 1 ? W / 2 : 3 + (i * (W - 8)) / (n - 1));
  const y = (v: number) => 4 + (H - 8) * (1 - v / mx);
  let d = "";
  let pen = false;
  let fin: [number, number] | null = null;
  for (let i = 0; i < n; i++) {
    const v = vals[i];
    if (v == null) {
      pen = false;
      continue;
    }
    d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1);
    pen = true;
    fin = [x(i), y(v)];
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="ml-auto block">
      <line x1={0} x2={W} y1={H - 4} y2={H - 4} stroke="var(--border)" />
      {d && <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />}
      {fin && <circle cx={fin[0]} cy={fin[1]} r={3} fill={color} />}
    </svg>
  );
}

const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
/** Eje corto: 12.000 → "12 mil". */
export function numCorto(v: number): string {
  return v >= 10000 ? NF.format(Math.round(v / 1000)) + " mil" : NF.format(v);
}
