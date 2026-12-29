"use client";

import { useRef, useState } from "react";
import { ChevronRight, LoaderCircle } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { ETIQUETA, NUM } from "@/components/expedicion/comunes";
import { vibrar } from "@/components/expedicion/control/dispositivo";
import { TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { Lector } from "@/components/expedicion/control/Lector";
import { useAbiertos, useIniciarControl } from "@/hooks/queries/useControlBultos";
import { cn } from "@/lib/utils";
import { hojaDeCodigo, type Control } from "@/schemas/expedicion/controlBultos";

/** Paso 1: escanear la hoja de ruta o seguir un control abierto. */
export function PasoHoja({ onIniciado }: { onIniciado: (control: Control) => void }) {
  const iniciar = useIniciarControl();
  const [ajeno, setAjeno] = useState<string | null>(null);
  // Candado síncrono contra doble toque (el estado de React llega un render tarde).
  const ocupado = useRef(false);

  const empezar = (hoja: number) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setAjeno(null);
    iniciar.mutate(hoja, {
      onSuccess: onIniciado,
      onSettled: () => {
        ocupado.current = false;
      },
    });
  };

  const leer = (codigo: string) => {
    if (ocupado.current) return;
    const hoja = hojaDeCodigo(codigo);
    vibrar(hoja === null ? "ajeno" : "nuevo");
    if (hoja !== null) {
      empezar(hoja);
      return;
    }
    iniciar.reset();
    setAjeno(codigo);
  };

  const hojaFallida = iniciar.isError ? iniciar.variables : null;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-foreground">Escaneá el código de la hoja de ruta.</p>
      <Lector pausado={iniciar.isPending} etiqueta="Código de la hoja" ejemplo="HDR-12" onLeer={leer} />

      {iniciar.isPending && (
        <p
          role="status"
          className="flex items-center gap-3 rounded-xl border border-teal-500/40 bg-teal-500/10 p-4 text-base font-semibold text-teal-700 dark:text-teal-300"
        >
          <LoaderCircle aria-hidden className="h-5 w-5 shrink-0 animate-spin" strokeWidth={1.75} />
          Buscando los bultos de la hoja…
        </p>
      )}
      {ajeno !== null && (
        <Aviso tono="rose" role="alert" className="text-base">
          Ese código no es de una hoja de ruta: <span className={cn(NUM, "break-all")}>{ajeno}</span>
        </Aviso>
      )}
      {iniciar.error && (
        <div className="flex flex-col gap-2">
          <Aviso tono="rose" role="alert" className="text-base">
            {iniciar.error.message}
          </Aviso>
          {hojaFallida != null && (
            <button type="button" onClick={() => empezar(hojaFallida)} className={TACTIL_TEAL_SUAVE}>
              Reintentar con <CodigoHoja id={hojaFallida} />
            </button>
          )}
        </div>
      )}

      <Abiertos bloqueado={iniciar.isPending} onElegir={empezar} />
    </div>
  );
}

function Abiertos({ bloqueado, onElegir }: { bloqueado: boolean; onElegir: (hoja: number) => void }) {
  const { data, isPending, error, refetch, isFetching } = useAbiertos();

  return (
    <section aria-labelledby="controles-abiertos" className="flex flex-col gap-2">
      <h2 id="controles-abiertos" className={ETIQUETA}>
        Tus controles abiertos
      </h2>
      {isPending ? (
        <div aria-busy="true" className="h-16 animate-pulse rounded-xl bg-teal-500/10" />
      ) : data ? (
        data.abiertos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tenés controles sin terminar.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.abiertos.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={() => onElegir(a.hojaId)}
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-l-4 border-border/70 border-l-teal-500 bg-card px-3 py-2 text-left transition-colors duration-150 ease-out hover:bg-teal-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50"
                >
                  <span className="min-w-0 flex-1">
                    <CodigoHoja id={a.hojaId} className="block text-base text-foreground" />
                    <span className="block truncate text-sm text-muted-foreground">
                      <NombreLocal local={a.local} />
                    </span>
                  </span>
                  <span className={cn(NUM, "shrink-0 text-base font-semibold text-foreground")}>
                    {a.escaneados} / {a.esperados}
                  </span>
                  <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <Aviso tono="rose">{error?.message}</Aviso>
          <button type="button" disabled={isFetching} onClick={() => void refetch()} className={TACTIL_TEAL_SUAVE}>
            Reintentar
          </button>
        </>
      )}
    </section>
  );
}
