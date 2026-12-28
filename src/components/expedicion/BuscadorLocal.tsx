"use client";

import { useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { INPUT_CLASS } from "@/components/admin/primitivas";
import { ETIQUETA, NUM } from "@/components/expedicion/comunes";
import { filtrarClientes } from "@/lib/predespacho/logica";
import { cn } from "@/lib/utils";
import type { Local } from "@/schemas/expedicion/interlocales";

const MAX_RESULTADOS = 8;

/** Elige un local por código o nombre, filtrando en memoria. */
export function BuscadorLocal({
  etiqueta,
  locales,
  local,
  onElegir,
  error,
}: {
  etiqueta: string;
  locales: readonly Local[];
  local: Local | null;
  onElegir: (l: Local | null) => void;
  error?: string;
}) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cambiarRef = useRef<HTMLButtonElement>(null);

  const idLista = `${id}-lista`;
  const idError = `${id}-error`;
  const idOpcion = (i: number) => `${id}-opcion-${i}`;

  const resultados = filtrarClientes(locales, q, MAX_RESULTADOS);
  const desplegado = abierto && q.trim() !== "";
  // Un refetch puede acortar la lista con el buscador abierto.
  const indice = Math.min(activo, resultados.length - 1);

  const elegir = (l: Local) => {
    onElegir(l);
    setQ("");
    setAbierto(false);
    requestAnimationFrame(() => cambiarRef.current?.focus());
  };

  const cambiar = () => {
    onElegir(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setAbierto(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const elegido = desplegado ? resultados[indice] : undefined;
      if (elegido) elegir(elegido);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!desplegado) {
        setAbierto(true);
        return;
      }
      if (resultados.length === 0) return;
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setActivo((indice + paso + resultados.length) % resultados.length);
    }
  };

  const mensajeError = error && (
    <span id={idError} className="text-xs font-medium text-rose-700 dark:text-rose-300">
      {error}
    </span>
  );

  if (local) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className={ETIQUETA}>{etiqueta}</span>
        <div
          className={cn(
            "flex h-10 items-center gap-2 rounded-lg border border-teal-500/50 bg-teal-500/10 px-3 text-sm",
            error && "border-rose-500/60"
          )}
        >
          <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{local.codigo}</span>
          <span className="min-w-0 flex-1 truncate text-foreground" title={local.nombre}>
            {local.nombre}
          </span>
          <button
            ref={cambiarRef}
            type="button"
            onClick={cambiar}
            aria-label={`Cambiar ${etiqueta.toLowerCase()} (${local.codigo} ${local.nombre})`}
            aria-describedby={error ? idError : undefined}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-60 dark:text-teal-300"
          >
            <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Cambiar
          </button>
        </div>
        {mensajeError}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={ETIQUETA}>
        {etiqueta}
      </label>
      <div className="relative">
        <Search
          aria-hidden
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-teal-500"
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={desplegado}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={desplegado && indice >= 0 ? idOpcion(indice) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? idError : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActivo(0);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setAbierto(false)}
          onKeyDown={alTeclear}
          placeholder="Código o nombre…"
          autoComplete="off"
          className={cn(
            INPUT_CLASS,
            "pl-9 focus-visible:border-teal-500 focus-visible:ring-teal-500/30",
            error && "border-rose-500/60"
          )}
        />
        {desplegado && (
          <div className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-border bg-card shadow-lg">
            {resultados.length === 0 && (
              <p role="status" className="px-3 py-2.5 text-xs text-muted-foreground">
                No hay locales que coincidan.
              </p>
            )}
            <ul id={idLista} role="listbox" aria-label={`Locales para ${etiqueta.toLowerCase()}`}>
              {resultados.map((l, i) => (
                <li
                  key={l.codigo}
                  id={idOpcion(i)}
                  role="option"
                  aria-selected={i === indice}
                  // Sin esto el campo pierde el foco y la lista se cierra antes del clic.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setActivo(i)}
                  onClick={() => elegir(l)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 border-b border-border/60 px-3 py-2 text-sm last:border-b-0",
                    i === indice && "bg-teal-500/10"
                  )}
                >
                  <span className={cn(NUM, "w-14 shrink-0 font-semibold text-teal-600 dark:text-teal-400")}>{l.codigo}</span>
                  <span className="min-w-0 flex-1 truncate text-foreground">{l.nombre}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {mensajeError}
    </div>
  );
}
