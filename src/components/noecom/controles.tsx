"use client";

import { ChevronDown, FilterX, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Campo compacto (select/input) de las barras de filtros. */
export const CAMPO_CLASS =
  "h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30";

export function EtiquetaFiltro({
  children,
  htmlFor,
}: {
  children: React.ReactNode;
  htmlFor?: string;
}) {
  const clase = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";
  return htmlFor ? (
    <label htmlFor={htmlFor} className={clase}>
      {children}
    </label>
  ) : (
    <span className={clase}>{children}</span>
  );
}

/** Tarjeta que agrupa los filtros de una pantalla. */
export function PanelFiltros({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-label="Filtros"
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4 shadow-xs"
    >
      {children}
    </section>
  );
}

export type OpcionFiltro = { valor: string; etiqueta: string };

/** Select con "Todos" (= ""). */
export function SelectFiltro({
  etiqueta,
  valor,
  onCambiar,
  opciones,
  textoTodos = "Todos",
  conTodos = true,
  className,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  opciones: readonly OpcionFiltro[];
  textoTodos?: string;
  conTodos?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <EtiquetaFiltro htmlFor={id}>{etiqueta}</EtiquetaFiltro>
      <select
        id={id}
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        className={cn(CAMPO_CLASS, "w-full min-w-36", valor !== "" && conTodos && "border-violet-500")}
      >
        {conTodos && <option value="">{textoTodos}</option>}
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Búsqueda de texto con ícono. */
export function BusquedaFiltro({
  etiqueta,
  valor,
  onCambiar,
  placeholder,
  className,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <EtiquetaFiltro htmlFor={id}>{etiqueta}</EtiquetaFiltro>
      <div className="relative">
        <Search
          aria-hidden
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-blue-500"
        />
        <input
          id={id}
          type="search"
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          placeholder={placeholder}
          className={cn(CAMPO_CLASS, "w-full pl-8 placeholder:text-muted-foreground/70")}
        />
      </div>
    </div>
  );
}

export function BotonLimpiar({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 text-sm font-semibold text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300"
    >
      <FilterX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      Limpiar filtros
    </button>
  );
}

/**
 * Multi-select con checkboxes y "Seleccionar / Deseleccionar todos".
 * Selección vacía = sin filtro (todos).
 */
export function SelectorMultiple({
  etiqueta,
  opciones,
  seleccion,
  onCambiar,
  textoTodos = "Todos",
  className,
}: {
  etiqueta: string;
  opciones: readonly OpcionFiltro[];
  seleccion: readonly string[];
  onCambiar: (sel: string[]) => void;
  textoTodos?: string;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const idEtiqueta = useId();
  const idPanel = useId();

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (raiz.current && e.target instanceof Node && !raiz.current.contains(e.target)) {
        setAbierto(false);
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierto]);

  const elegidos = new Set(seleccion);
  const resumen =
    seleccion.length === 0 || seleccion.length === opciones.length
      ? textoTodos
      : seleccion.length === 1
        ? (opciones.find((o) => o.valor === seleccion[0])?.etiqueta ?? "1 seleccionado")
        : `${seleccion.length} seleccionados`;
  const filtrando = seleccion.length > 0 && seleccion.length < opciones.length;

  const alternar = (valor: string) => {
    onCambiar(
      elegidos.has(valor) ? seleccion.filter((v) => v !== valor) : [...seleccion, valor]
    );
  };

  return (
    <div ref={raiz} className={cn("relative flex flex-col gap-1", className)}>
      <span id={idEtiqueta} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {etiqueta}
      </span>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={abierto}
        aria-controls={idPanel}
        aria-labelledby={idEtiqueta}
        aria-describedby={`${idPanel}-resumen`}
        onClick={() => setAbierto((v) => !v)}
        className={cn(
          CAMPO_CLASS,
          "inline-flex w-full min-w-44 items-center justify-between gap-2 text-left",
          filtrando && "border-violet-500"
        )}
      >
        <span id={`${idPanel}-resumen`} className="truncate">
          {resumen}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
            abierto && "rotate-180"
          )}
        />
      </button>

      {abierto && (
        <div
          id={idPanel}
          role="group"
          aria-labelledby={idEtiqueta}
          className="absolute top-full left-0 z-30 mt-1 w-72 max-w-[90vw] rounded-xl border border-border bg-card p-2 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-1 pb-2">
            <button
              type="button"
              onClick={() => onCambiar(opciones.map((o) => o.valor))}
              className="rounded-md px-2 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400"
            >
              Seleccionar todos
            </button>
            <button
              type="button"
              onClick={() => onCambiar([])}
              className="rounded-md px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 dark:text-rose-400"
            >
              Deseleccionar todos
            </button>
          </div>
          {opciones.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">Sin opciones disponibles.</p>
          ) : (
            <ul className="mt-1 max-h-64 overflow-y-auto">
              {opciones.map((o) => (
                <li key={o.valor}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-blue-500/5">
                    <input
                      type="checkbox"
                      checked={elegidos.has(o.valor)}
                      onChange={() => alternar(o.valor)}
                      className="h-4 w-4 accent-blue-500"
                    />
                    <span className="truncate">{o.etiqueta}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Botón "Mostrar más" para paginar en el cliente. */
export function MostrarMas({
  visibles,
  total,
  paso,
  onMostrarMas,
}: {
  visibles: number;
  total: number;
  paso: number;
  onMostrarMas: () => void;
}) {
  if (visibles >= total) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border/70 px-4 py-3">
      <span className="text-sm text-muted-foreground">
        Mostrando{" "}
        <span className="font-mono font-semibold tabular-nums tracking-tight text-foreground">
          {visibles.toLocaleString("es-AR")}
        </span>{" "}
        de{" "}
        <span className="font-mono font-semibold tabular-nums tracking-tight text-foreground">
          {total.toLocaleString("es-AR")}
        </span>
      </span>
      <button
        type="button"
        onClick={onMostrarMas}
        className="inline-flex h-8 items-center rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 text-sm font-semibold text-blue-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-300"
      >
        Mostrar {Math.min(paso, total - visibles).toLocaleString("es-AR")} más
      </button>
    </div>
  );
}
