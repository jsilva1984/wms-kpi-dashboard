"use client";

import { useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { INPUT_CLASS } from "@/components/admin/primitivas";
import { NUM } from "@/components/predespacho/comunes";
import { useBuscarClientes } from "@/hooks/queries/usePredespacho";
import { cn } from "@/lib/utils";
import type { ClienteWms } from "@/schemas/predespacho/predespacho";

export const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

/** Buscador de clientes (locales) del WMS: tipeo con debounce → lista → elegido con "Cambiar". */
export function BuscadorCliente({
  cliente,
  onElegir,
  deshabilitado,
  etiqueta = "Cliente destino",
}: {
  cliente: ClienteWms | null;
  onElegir: (c: ClienteWms | null) => void;
  deshabilitado: boolean;
  etiqueta?: string;
}) {
  const [q, setQ] = useState("");
  const { clientes, buscando, error, habilitado, escribiendo } = useBuscarClientes(cliente ? "" : q);
  const id = useId();
  const idLista = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  if (cliente) {
    return (
      <div className="flex flex-col gap-1">
        <span id={id} className={ETIQUETA}>
          {etiqueta}
        </span>
        <div
          aria-labelledby={id}
          className="flex h-10 items-center gap-2 rounded-lg border border-teal-500/50 bg-teal-500/10 px-3 text-sm"
        >
          <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{cliente.codigo}</span>
          <span className="min-w-0 flex-1 truncate text-foreground">{cliente.nombre}</span>
          <button
            type="button"
            onClick={() => {
              onElegir(null);
              setQ("");
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            disabled={deshabilitado}
            aria-label={`Cambiar ${etiqueta.toLowerCase()} (${cliente.codigo})`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-60 dark:text-teal-300"
          >
            <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Cambiar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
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
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Código o nombre (mín. 2 letras)"
          autoComplete="off"
          aria-controls={habilitado ? idLista : undefined}
          className={cn(INPUT_CLASS, "pl-9")}
          disabled={deshabilitado}
        />
      </div>
      {habilitado && (
        <div id={idLista} className="rounded-lg border border-border" aria-live="polite">
          {buscando && clientes.length === 0 ? (
            <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-teal-500" strokeWidth={1.75} />
              Buscando…
            </p>
          ) : error ? (
            <p className="px-3 py-2.5 text-xs text-rose-600 dark:text-rose-400">{error.message}</p>
          ) : clientes.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground">
              {escribiendo ? "Buscando…" : "Sin coincidencias en los clientes del WMS."}
            </p>
          ) : (
            <ul aria-label="Clientes del WMS" className={cn("max-h-56 overflow-y-auto", buscando && "opacity-70")}>
              {clientes.map((c) => (
                <li key={c.clienteId}>
                  <button
                    type="button"
                    onClick={() => {
                      onElegir(c);
                      setQ("");
                    }}
                    disabled={deshabilitado}
                    className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left text-sm transition-colors duration-150 ease-out last:border-b-0 hover:bg-teal-500/5 focus-visible:bg-teal-500/10 focus-visible:outline-none"
                  >
                    <span className={cn(NUM, "w-16 shrink-0 font-semibold text-teal-600 dark:text-teal-400")}>
                      {c.codigo}
                    </span>
                    <span aria-hidden className="text-muted-foreground">
                      ·
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{c.nombre}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
