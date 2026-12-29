"use client";

import { useEffect, useId, useRef } from "react";

import { Aviso } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { TACTIL_ROSE_SUAVE, TACTIL_TEAL } from "@/components/expedicion/control/estilos";
import { bultosTexto, ListaBultos } from "@/components/expedicion/control/ListaBultos";
import type { BultoControl } from "@/schemas/expedicion/controlBultos";

interface DialogoFaltanProps {
  faltan: readonly BultoControl[];
  /** Se está cerrando el control. */
  pendiente: boolean;
  error: string | null;
  onSeguir: () => void;
  onCerrarConFaltante: () => void;
}

/** Se monta abierto. `<dialog>` nativo: el navegador atrapa el foco y Escape equivale a "Seguir escaneando". */
export function DialogoFaltan({ faltan, pendiente, error, onSeguir, onCerrarConFaltante }: DialogoFaltanProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      onCancel={(e) => {
        // Lo cierra el padre al desmontarlo; así no se va con un pedido en curso.
        e.preventDefault();
        if (!pendiente) onSeguir();
      }}
      onClose={() => {
        // Chrome cierra igual ante un segundo "atrás" seguido.
        if (pendiente) ref.current?.showModal();
        else onSeguir();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-t-4 border-border/70 border-t-amber-500 bg-card p-0 text-card-foreground shadow-xl backdrop:bg-background/80"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={tituloId} className="text-xl font-bold tracking-tight text-foreground">
          {faltan.length === 1 ? "Falta" : "Faltan"} <span className={NUM}>{faltan.length}</span>{" "}
          {bultosTexto(faltan.length)}
        </h2>
        <ListaBultos bultos={faltan} className="max-h-[45dvh] overflow-y-auto" />
        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}
        <div className="flex flex-col gap-3">
          <button type="button" autoFocus disabled={pendiente} onClick={onSeguir} className={TACTIL_TEAL}>
            Seguir escaneando
          </button>
          <button
            type="button"
            disabled={pendiente}
            aria-busy={pendiente}
            onClick={onCerrarConFaltante}
            className={TACTIL_ROSE_SUAVE}
          >
            {pendiente ? "Cerrando…" : "Cerrar con faltante"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
