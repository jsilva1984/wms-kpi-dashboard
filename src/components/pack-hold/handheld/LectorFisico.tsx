"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Keyboard, ScanBarcode, ScanLine } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { vibrar } from "@/components/expedicion/control/dispositivo";
import { TACTIL_TEAL, TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { cn } from "@/lib/utils";

interface LectorFisicoProps {
  /** Qué se espera: "Código del contenedor". */
  etiqueta: string;
  /** false = no se tomó porque hay otra lectura en curso. */
  onLeer: (codigo: string) => boolean;
}

const enOtroCampo = (campo: HTMLElement | null): boolean => {
  const foco = document.activeElement;
  return foco !== campo && foco !== null && foco.matches("input, select, textarea, [contenteditable='true']");
};

/** El lector del equipo escribe el código y manda Enter en un campo oculto que no abre el teclado en pantalla. */
export function LectorFisico({ etiqueta, onLeer }: LectorFisicoProps) {
  const [escribiendo, setEscribiendo] = useState(false);
  const [ignorado, setIgnorado] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const campoId = useId();

  useEffect(() => {
    campo.current?.focus({ preventScroll: !escribiendo });
    if (escribiendo) return;

    const enfocar = () => {
      if (!enOtroCampo(campo.current)) campo.current?.focus({ preventScroll: true });
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") enfocar();
    };
    // Después de un toque (también en un botón, que ya hizo lo suyo): si no, el Enter del lector lo volvería a apretar.
    // detail 0 = botón activado con el teclado: ahí el foco se queda.
    const alTocar = (e: MouseEvent) => {
      if (e.detail > 0) enfocar();
    };
    // Si el foco quedó en otro lado, la primera letra del lector lo trae y ya se escribe en el campo.
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey) enfocar();
    };

    window.addEventListener("focus", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    document.addEventListener("click", alTocar);
    document.addEventListener("keydown", alTeclear, true);
    return () => {
      window.removeEventListener("focus", alVolver);
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("click", alTocar);
      document.removeEventListener("keydown", alTeclear, true);
    };
  }, [escribiendo]);

  // Campo sin estado: el lector escribe más rápido de lo que conviene renderizar.
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const input = campo.current;
    const codigo = input?.value.trim();
    if (!input || !codigo) return;
    if (onLeer(codigo)) {
      input.value = "";
      setIgnorado(null);
      setEscribiendo(false);
      return;
    }
    // Lo escrito a mano queda en el campo para cargarlo cuando termine la anterior.
    if (!escribiendo) input.value = "";
    vibrar("repetido");
    setIgnorado(codigo);
  };

  return (
    <div className="flex flex-col gap-2">
      {ignorado !== null && (
        <Aviso tono="amber" role="alert" className="text-base">
          <span className={cn(NUM, "break-all")}>{ignorado}</span> no se tomó: todavía se procesaba la lectura anterior.
          Volvé a escanearlo si hace falta.
        </Aviso>
      )}
      {escribiendo ? (
        <form key="escribir" onSubmit={enviar} className="flex flex-col gap-1.5">
          <label htmlFor={campoId} className="text-sm font-semibold text-foreground">
            {etiqueta}
          </label>
          <div className="flex gap-2">
            <input
              ref={campo}
              id={campoId}
              maxLength={60}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              className={cn(
                NUM,
                "h-12 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:border-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
              )}
            />
            <button type="submit" className={TACTIL_TEAL}>
              Cargar
            </button>
          </div>
        </form>
      ) : (
        <form key="lector" onSubmit={enviar} className="group relative">
          <input
            ref={campo}
            aria-label={`${etiqueta} (lector)`}
            inputMode="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="sr-only"
          />
          <p className="hidden min-h-12 items-center justify-center gap-2 rounded-lg border border-dashed border-teal-500/50 bg-teal-500/5 px-3 text-base font-semibold text-teal-700 group-focus-within:flex dark:text-teal-300">
            <ScanLine aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            Lector listo
          </p>
          <p className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-dashed border-amber-500/60 bg-amber-500/10 px-3 text-base font-semibold text-amber-800 group-focus-within:hidden dark:text-amber-300">
            <ScanBarcode aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            Tocá acá para usar el lector
          </p>
        </form>
      )}
      <button type="button" onClick={() => setEscribiendo((v) => !v)} className={TACTIL_TEAL_SUAVE}>
        {escribiendo ? (
          <ScanBarcode aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <Keyboard aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        )}
        {escribiendo ? "Volver al lector" : "Escribir el código"}
      </button>
    </div>
  );
}
