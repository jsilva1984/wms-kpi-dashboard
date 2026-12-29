"use client";

import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff } from "lucide-react";

import { abrirCamara, ErrorCamara, type Camara } from "@/components/expedicion/control/camara";
import { useVisible } from "@/components/expedicion/control/dispositivo";
import { cn } from "@/lib/utils";

interface LectorCamaraProps {
  /** Suelta la cámara mientras sea true. */
  pausado: boolean;
  onLeer: (codigo: string) => void;
  onFalla: (error: ErrorCamara) => void;
}

/** Visor que lee code_128. La cámara se suelta al pausar, al ocultar la pestaña y al desmontar. */
export function LectorCamara({ pausado, onLeer, onFalla }: LectorCamaraProps) {
  const video = useRef<HTMLVideoElement>(null);
  const vistos = useRef(new Map<string, number>());
  const [camara, setCamara] = useState<Camara | null>(null);
  const [encendida, setEncendida] = useState(false);
  const visible = useVisible();
  const activa = visible && !pausado;

  // Los avisos van por ref: un render del padre no tiene que reabrir la cámara.
  const avisos = useRef({ onLeer, onFalla });
  useEffect(() => {
    avisos.current = { onLeer, onFalla };
  }, [onLeer, onFalla]);

  useEffect(() => {
    const elemento = video.current;
    if (!activa || !elemento) return;
    const corte = new AbortController();
    abrirCamara({
      video: elemento,
      vistos: vistos.current,
      alLeer: (codigo) => avisos.current.onLeer(codigo),
      alCortarse: (e) => avisos.current.onFalla(e),
      signal: corte.signal,
    }).then(
      (c) => {
        if (!corte.signal.aborted) setCamara(c);
      },
      (e: unknown) => {
        if (corte.signal.aborted) return;
        avisos.current.onFalla(e instanceof ErrorCamara ? e : new ErrorCamara("No se pudo abrir la cámara.", true));
      }
    );
    return () => {
      corte.abort();
      setCamara(null);
      setEncendida(false);
    };
  }, [activa]);

  const linterna = camara?.linterna ?? null;
  const alternarLinterna = () => {
    // Hay equipos que dicen tener linterna y después la rechazan: el botón queda como estaba.
    linterna?.(!encendida).then(
      () => setEncendida(!encendida),
      () => undefined
    );
  };

  return (
    <div className="relative aspect-4/3 w-full overflow-hidden rounded-xl border border-teal-500/40 bg-slate-950">
      <video ref={video} muted playsInline aria-label="Visor de la cámara" className="h-full w-full object-cover" />
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-6 inset-y-14 rounded-lg border-2",
          camara ? "border-teal-400" : "border-teal-400/30"
        )}
      />
      {!camara && (
        <p className="absolute inset-0 flex items-center justify-center text-sm font-medium text-slate-200">
          {pausado ? "Cámara en pausa" : "Abriendo la cámara…"}
        </p>
      )}
      {linterna && (
        <button
          type="button"
          onClick={alternarLinterna}
          aria-pressed={encendida}
          aria-label="Linterna"
          className={cn(
            "absolute right-2 bottom-1 inline-flex h-12 w-12 items-center justify-center rounded-full transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400",
            encendida ? "bg-amber-400 text-amber-950" : "bg-slate-900/80 text-white"
          )}
        >
          {encendida ? (
            <Flashlight aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          ) : (
            <FlashlightOff aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          )}
        </button>
      )}
    </div>
  );
}
