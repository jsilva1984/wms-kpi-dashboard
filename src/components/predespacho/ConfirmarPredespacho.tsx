"use client";

import { useId, useState } from "react";
import { AlertTriangle, Send } from "lucide-react";
import { BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import { BOTON_EXITO, entero, NUM } from "@/components/predespacho/comunes";
import { cn } from "@/lib/utils";
import type { OrigenPredespacho, Plan } from "@/schemas/predespacho/predespacho";

const PALABRA = "GUARDAR";

/**
 * Confirmación fuerte antes de escribir en el WMS: hay que tipear GUARDAR (exacto, en mayúsculas).
 * Se desmonta al vaciar la selección, así que el texto tipeado se reinicia solo.
 */
export function ConfirmarPredespacho({
  origen = "remanentes",
  planes,
  deshabilitado,
  onPredespachar,
  onCancelar,
}: {
  origen?: OrigenPredespacho;
  planes: readonly Plan[];
  deshabilitado: boolean;
  onPredespachar: () => void;
  onCancelar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const idInput = useId();
  const idTitulo = useId();
  const idDesc = useId();
  const contenedores = planes.reduce((s, p) => s + p.contenedores.length, 0);
  const confirmado = texto === PALABRA;

  return (
    <section
      aria-labelledby={idTitulo}
      aria-describedby={idDesc}
      className="flex flex-col gap-3 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 p-4"
    >
      <h3
        id={idTitulo}
        className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300"
      >
        <AlertTriangle aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        Esto ESCRIBE en el WMS y genera remitos reales
      </h3>
      <p id={idDesc} className="text-sm text-amber-900 dark:text-amber-200">
        Se van a predespachar <span className={cn(NUM, "font-semibold")}>{entero(planes.length)}</span>{" "}
        {planes.length === 1 ? "plan" : "planes"} (<span className={cn(NUM, "font-semibold")}>{entero(contenedores)}</span>{" "}
        {contenedores === 1 ? "contenedor" : "contenedores"}):{" "}
        {origen === "despacho"
          ? "se genera el remito de cada contenedor con el local que ya tiene asignado en el WMS (no se reasigna nada)"
          : "primero se reasigna cada contenedor al local destino y después se genera su remito"}
        , un plan por vez con 1 s de pausa. Un remito generado solo lo puede eliminar un ADMIN en el WMS.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-56 flex-1 flex-col gap-1 sm:max-w-xs">
          <label
            htmlFor={idInput}
            className="text-xs font-semibold tracking-wide text-amber-800 uppercase dark:text-amber-300"
          >
            Escribí GUARDAR para confirmar
          </label>
          <input
            id={idInput}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && confirmado && !deshabilitado) onPredespachar();
            }}
            autoComplete="off"
            spellCheck={false}
            disabled={deshabilitado}
            aria-invalid={texto !== "" && !confirmado}
            className={cn(
              INPUT_CLASS,
              NUM,
              "border-amber-500/50 bg-card",
              confirmado && "border-emerald-500 focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30"
            )}
          />
        </div>
        <button
          type="button"
          onClick={onPredespachar}
          disabled={!confirmado || deshabilitado}
          className={BOTON_EXITO}
        >
          <Send aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Predespachar
        </button>
        <button type="button" onClick={onCancelar} disabled={deshabilitado} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </section>
  );
}
