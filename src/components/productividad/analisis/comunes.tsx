"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { Check, ClipboardCopy } from "lucide-react";

import { POCAS_JORNADAS } from "@/lib/productividad/analisis";
import { cn } from "@/lib/utils";

/**
 * Piezas chicas compartidas por las vistas de análisis de Productividad del CD.
 * Clases de números: `NUM` (font-mono tabular-nums tracking-tight, regla del sistema de diseño).
 */

export const NUM = "font-mono tabular-nums tracking-tight";

/** Tarjeta de sección con título, ayuda y acciones a la derecha. */
export function Tarjeta({
  titulo,
  hint,
  acciones,
  children,
  className,
}: {
  titulo: ReactNode;
  hint?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border border-border bg-card p-4 shadow-sm", className)}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-foreground">{titulo}</h2>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        {acciones && <div className="ml-auto flex items-center gap-2">{acciones}</div>}
      </div>
      {children}
    </section>
  );
}

/**
 * Copia la tabla `tablaId` como texto separado por tabulaciones (para pegar en Excel).
 * Si una celda tiene `data-raw`, se copia ese valor en lugar del texto visible.
 */
export function CopiarTabla({ tablaId }: { tablaId: string }) {
  const [estado, setEstado] = useState<"idle" | "ok" | "error">("idle");
  const copiar = async () => {
    const tabla = document.getElementById(tablaId);
    if (!tabla) return;
    const texto = [...tabla.querySelectorAll("tr")]
      .map((tr) =>
        [...tr.querySelectorAll("th,td")]
          .map((c) => ((c as HTMLElement).dataset.raw ?? c.textContent ?? "").replace(/\s+/g, " ").trim())
          .join("\t"),
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(texto);
      setEstado("ok");
    } catch {
      setEstado("error");
    }
    setTimeout(() => setEstado("idle"), 2000);
  };
  return (
    <button
      type="button"
      onClick={copiar}
      title="Copiar la tabla para pegar en Excel"
      className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground"
    >
      {estado === "ok" ? (
        <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
      ) : (
        <ClipboardCopy className="h-3.5 w-3.5" strokeWidth={1.75} />
      )}
      {estado === "ok" ? "Copiada" : estado === "error" ? "No se pudo copiar" : "Copiar tabla"}
    </button>
  );
}

/** Pastilla "pocas jornadas" (menos de POCAS_JORNADAS): resultado poco confiable. */
export function PocasJornadas({ w }: { w: number }) {
  if (w >= POCAS_JORNADAS) return null;
  return (
    <span
      title={`Menos de ${POCAS_JORNADAS} jornadas: tomalo con cuidado`}
      className="ml-1.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
    >
      pocas jornadas
    </span>
  );
}

/**
 * Fondo divergente para mapas de calor: azul si `v` supera a `ref`, rosa si queda abajo.
 * Intensidad proporcional al desvío (±50 % = máximo), como el reporte.
 */
export function estiloDivergente(v: number | null | undefined, ref: number | null | undefined): CSSProperties {
  if (v == null || !ref) return {};
  const r = v / ref - 1;
  const a = Math.min(1, Math.abs(r) / 0.5);
  const color = r >= 0 ? "#3B82F6" : "#F43F5E";
  return { backgroundColor: `color-mix(in srgb, ${color} ${Math.round(a * 42)}%, transparent)` };
}

/** Control segmentado (botones excluyentes). */
export function Segmentado<T extends string>({
  opciones,
  valor,
  onChange,
  ariaLabel,
}: {
  opciones: readonly (readonly [T, string])[];
  valor: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
      {opciones.map(([k, l]) => (
        <button
          key={k}
          type="button"
          aria-pressed={valor === k}
          onClick={() => onChange(k)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ease-out",
            valor === k ? "bg-blue-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Estado vacío cuando los filtros no dejan ninguna jornada. */
export function SinJornadas() {
  return (
    <div className="rounded-xl border border-dashed border-border p-8 text-center">
      <p className="text-sm font-semibold text-foreground">No hay jornadas con estos filtros</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Probá ampliar el período, sumar marcas o procesos, o permitir más procesos por día.
      </p>
    </div>
  );
}
