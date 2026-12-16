"use client";

import { useId } from "react";
import { Layers, Store } from "lucide-react";
import { entero, NUM } from "@/components/predespacho/comunes";
import { cn } from "@/lib/utils";
import type { CrearPlanResponse } from "@/schemas/predespacho/predespacho";

/* ---------------- Reparto: un plan con todo / un plan por local ---------------- */

const OPCIONES_REPARTO = [
  { porLocal: false, texto: "Un plan con todo", icono: Layers },
  { porLocal: true, texto: "Un plan por local", icono: Store },
] as const;

/** Radio "Un plan con todo" (por defecto) / "Un plan por local" (despacho). */
export function SelectorReparto({
  porLocal,
  onCambiar,
  deshabilitado = false,
}: {
  porLocal: boolean;
  onCambiar: (porLocal: boolean) => void;
  deshabilitado?: boolean;
}) {
  const nombre = useId();
  return (
    <fieldset className="flex flex-col gap-1" disabled={deshabilitado}>
      <legend className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Armado</legend>
      <div className="flex flex-wrap gap-2">
        {OPCIONES_REPARTO.map((o) => {
          const activo = o.porLocal === porLocal;
          const Icono = o.icono;
          return (
            <label
              key={o.texto}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 ease-out has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500/40",
                activo
                  ? "border-blue-500/60 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                  : "border-border bg-card text-foreground hover:border-blue-500/40 hover:bg-blue-500/5",
                deshabilitado && "cursor-not-allowed opacity-60"
              )}
            >
              <input
                type="radio"
                name={nombre}
                checked={activo}
                onChange={() => onCambiar(o.porLocal)}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {o.texto}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/* ---------------- Resultado de crear ---------------- */

/** "Se crearon X plan(es) con Y contenedores (Z quedaron afuera)". */
export function TextoCreados({ respuesta }: { respuesta: CrearPlanResponse }) {
  const planes = respuesta.creados.length;
  const contenedores = respuesta.creados.reduce((s, c) => s + c.contenedores, 0);
  const afuera = respuesta.excluidos.length;
  return (
    <>
      Se {planes === 1 ? "creó" : "crearon"} <span className={cn(NUM, "font-semibold")}>{entero(planes)}</span>{" "}
      {planes === 1 ? "plan" : "planes"} con <span className={cn(NUM, "font-semibold")}>{entero(contenedores)}</span>{" "}
      {contenedores === 1 ? "contenedor" : "contenedores"}
      {afuera > 0 ? (
        <>
          {" "}
          (<span className={cn(NUM, "font-semibold")}>{entero(afuera)}</span>{" "}
          {afuera === 1 ? "quedó afuera" : "quedaron afuera"})
        </>
      ) : null}
      .
    </>
  );
}
