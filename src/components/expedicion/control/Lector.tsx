"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Keyboard } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import type { ErrorCamara } from "@/components/expedicion/control/camara";
import { TACTIL_TEAL, TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { LectorCamara } from "@/components/expedicion/control/LectorCamara";
import { cn } from "@/lib/utils";

interface LectorProps {
  /** Mientras sea true no lee: suelta la cámara y el campo no envía. */
  pausado: boolean;
  /** Nombre del campo para escribir. */
  etiqueta: string;
  ejemplo: string;
  onLeer: (codigo: string) => void;
}

/** Cámara o campo de texto. El campo también recibe a un lector físico, que escribe y manda Enter. */
export function Lector({ pausado, etiqueta, ejemplo, onLeer }: LectorProps) {
  const [escribiendo, setEscribiendo] = useState(false);
  const [falla, setFalla] = useState<ErrorCamara | null>(null);
  const [texto, setTexto] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const campoId = useId();

  // Al volver de una pausa (diálogo, inicio) el lector físico tiene que seguir escribiendo en el campo.
  useEffect(() => {
    if (!pausado) campo.current?.focus();
  }, [pausado]);

  if (!escribiendo && !falla) {
    return (
      <div className="flex flex-col gap-2">
        <LectorCamara pausado={pausado} onLeer={onLeer} onFalla={setFalla} />
        <button type="button" onClick={() => setEscribiendo(true)} className={TACTIL_TEAL_SUAVE}>
          <Keyboard aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Escribir el código
        </button>
      </div>
    );
  }

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const codigo = texto.trim();
    campo.current?.focus();
    if (pausado || !codigo) return;
    setTexto("");
    onLeer(codigo);
  };

  return (
    <div className="flex flex-col gap-3">
      {falla && (
        <Aviso tono="amber" role="status">
          {falla.message}
        </Aviso>
      )}
      <form onSubmit={enviar} className="flex flex-col gap-1.5">
        <label htmlFor={campoId} className="text-sm font-semibold text-foreground">
          {etiqueta}
        </label>
        <div className="flex gap-2">
          <input
            ref={campo}
            id={campoId}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={ejemplo}
            maxLength={100}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            className={cn(
              NUM,
              "h-12 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:border-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            )}
          />
          <button type="submit" disabled={pausado} className={TACTIL_TEAL}>
            Cargar
          </button>
        </div>
      </form>
      {(!falla || falla.reintentable) && (
        <button
          type="button"
          onClick={() => {
            setFalla(null);
            setEscribiendo(false);
          }}
          className={TACTIL_TEAL_SUAVE}
        >
          <Camera aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Volver a la cámara
        </button>
      )}
    </div>
  );
}
