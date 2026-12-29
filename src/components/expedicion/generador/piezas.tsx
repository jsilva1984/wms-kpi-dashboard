"use client";

import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { INPUT_CLASS } from "@/components/admin/primitivas";
import { ETIQUETA } from "@/components/expedicion/comunes";
import { cn } from "@/lib/utils";

export const CAMPO = cn(INPUT_CLASS, "focus-visible:border-teal-500 focus-visible:ring-teal-500/30");

export function Encabezado({ icono: Icono, titulo, id }: { icono: LucideIcon; titulo: string; id: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400">
        <Icono aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
      </div>
      <h2 id={id} className="text-base font-semibold tracking-tight text-foreground">
        {titulo}
      </h2>
    </div>
  );
}

/** Etiqueta + control asociado. */
export function Campo({
  etiqueta,
  opcional = false,
  className,
  children,
}: {
  etiqueta: string;
  opcional?: boolean;
  className?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className={ETIQUETA}>
        {etiqueta}
        {opcional && <span className="font-normal tracking-normal normal-case"> (opcional)</span>}
      </label>
      {children(id)}
    </div>
  );
}

/** Radios nativos con forma de botones: las flechas del teclado cambian la opción. */
export function Segmentado<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T;
  onCambiar: (v: T) => void;
}) {
  const nombre = useId();
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className={cn(ETIQUETA, "mb-1.5")}>{etiqueta}</legend>
      <div className="flex w-full gap-1 rounded-lg border border-border/70 bg-muted/40 p-1 sm:w-fit">
        {opciones.map((o) => (
          <label
            key={o.valor}
            className={cn(
              "flex min-h-8 grow cursor-pointer items-center justify-center rounded-md px-2 py-1 whitespace-nowrap sm:px-3 text-center text-sm font-semibold transition-colors duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-teal-500 sm:grow-0",
              valor === o.valor
                ? "bg-teal-600 text-white shadow-sm shadow-teal-500/30"
                : "text-muted-foreground hover:bg-teal-500/10 hover:text-foreground"
            )}
          >
            <input
              type="radio"
              name={nombre}
              value={o.valor}
              checked={valor === o.valor}
              onChange={() => onCambiar(o.valor)}
              className="sr-only"
            />
            {o.texto}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
