"use client";

import { CalendarDays } from "lucide-react";
import { useId } from "react";
import type { FiltroFecha } from "@/lib/noecom/filtrarPorRango";
import { rangoUltimosDias, type Semana } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import { CAMPO_CLASS, EtiquetaFiltro } from "@/components/noecom/controles";

/** Filtro de fecha de las pantallas (spec §2.8): el mismo que consume `filtrarPorRango`. */
export type { FiltroFecha };

export const PRESETS_DIAS = [
  { dias: 7, etiqueta: "Última semana" },
  { dias: 14, etiqueta: "Últimos 14 días" },
  { dias: 30, etiqueta: "Último mes" },
] as const;

export type DiasPreset = (typeof PRESETS_DIAS)[number]["dias"];

export const FILTRO_TODOS: FiltroFecha = { tipo: "todos" };

/** [hoy − (n−1), hoy] con "hoy" en hora de Argentina. */
export function filtroUltimosDias(dias: number): FiltroFecha {
  const r = rangoUltimosDias(dias);
  return { tipo: "rango", desde: r.desde, hasta: r.hasta };
}

/** Qué botón de días está activo (null si ninguno). */
export function diasDelFiltro(f: FiltroFecha): DiasPreset | null {
  if (f.tipo !== "rango") return null;
  for (const p of PRESETS_DIAS) {
    const r = rangoUltimosDias(p.dias);
    if (r.desde === f.desde && r.hasta === f.hasta) return p.dias;
  }
  return null;
}

/** desde/hasta para enviar al servidor (Resumen). */
export function rangoDelFiltro(f: FiltroFecha): { desde?: string; hasta?: string } {
  switch (f.tipo) {
    case "todos":
      return {};
    case "fecha":
      return { desde: f.fecha, hasta: f.fecha };
    default:
      return { desde: f.desde, hasta: f.hasta };
  }
}

/** Clase de botón tipo toggle (activo = blue sólido). */
export function claseToggle(activo: boolean): string {
  return cn(
    "inline-flex h-9 items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50",
    activo
      ? "border-blue-500 bg-blue-500 text-white shadow-sm shadow-blue-500/30"
      : "border-border bg-card text-foreground hover:border-blue-500/40"
  );
}

export function FiltroRango({
  valor,
  onCambiar,
  semanas,
  conFechaPuntual = false,
  permitirTodos = false,
}: {
  valor: FiltroFecha;
  onCambiar: (f: FiltroFecha) => void;
  /** De `semanasConDatosDe(fechas)`. */
  semanas: readonly Semana[];
  /** Muestra `<input type="date">` (Por Fecha). */
  conFechaPuntual?: boolean;
  /** Sin filtro es un valor válido (Resumen): volver a tocar el botón activo lo apaga. */
  permitirTodos?: boolean;
}) {
  const idSemana = useId();
  const idFecha = useId();
  const activo = diasDelFiltro(valor);
  const porDefecto = permitirTodos ? FILTRO_TODOS : filtroUltimosDias(7);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <EtiquetaFiltro>Período</EtiquetaFiltro>
        <div role="group" aria-label="Período" className="flex flex-wrap gap-1.5">
          {PRESETS_DIAS.map((p) => {
            const presionado = activo === p.dias;
            return (
              <button
                key={p.dias}
                type="button"
                aria-pressed={presionado}
                onClick={() =>
                  onCambiar(presionado && permitirTodos ? FILTRO_TODOS : filtroUltimosDias(p.dias))
                }
                className={claseToggle(presionado)}
              >
                {p.etiqueta}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <EtiquetaFiltro htmlFor={idSemana}>Semana</EtiquetaFiltro>
        <select
          id={idSemana}
          value={valor.tipo === "semana" ? valor.desde : ""}
          onChange={(e) => {
            const s = semanas.find((x) => x.desde === e.target.value);
            onCambiar(s ? { tipo: "semana", desde: s.desde, hasta: s.hasta } : porDefecto);
          }}
          className={cn(CAMPO_CLASS, "w-auto min-w-56", valor.tipo === "semana" && "border-violet-500")}
        >
          <option value="">Semana del año…</option>
          {semanas.map((s) => (
            <option key={s.desde} value={s.desde}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {conFechaPuntual && (
        <div className="flex flex-col gap-1">
          <EtiquetaFiltro htmlFor={idFecha}>Fecha puntual</EtiquetaFiltro>
          <div className="relative">
            <CalendarDays
              aria-hidden
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-blue-500"
            />
            <input
              id={idFecha}
              type="date"
              value={valor.tipo === "fecha" ? valor.fecha : ""}
              onChange={(e) =>
                onCambiar(e.target.value ? { tipo: "fecha", fecha: e.target.value } : porDefecto)
              }
              className={cn(
                CAMPO_CLASS,
                "w-auto pl-8 font-mono tabular-nums tracking-tight",
                valor.tipo === "fecha" && "border-violet-500"
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
}
