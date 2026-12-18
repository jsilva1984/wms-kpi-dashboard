"use client";

import { useEffect, useState } from "react";
import { CirclePause, DatabaseZap, Lock, RefreshCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO } from "@/components/admin/primitivas";
import { entero, haceTexto, NUM, PILL, TONO, tonoLectura } from "@/components/planificar/comunes";
import { useLeerWms } from "@/hooks/queries/usePlanificar";
import { cn } from "@/lib/utils";
import type { LineasGrtResponse } from "@/schemas/planificacion/grt";

export type TonoNotificacion = "emerald" | "amber" | "rose" | "blue";
export type NotificacionNueva = { tono: TonoNotificacion; titulo: string; detalle?: string };

const PUNTO: Record<"emerald" | "amber" | "rose", string> = {
  emerald: "bg-emerald-500 ring-[3px] ring-emerald-500/20",
  amber: "bg-amber-500 ring-[3px] ring-amber-500/20",
  rose: "bg-rose-500 ring-[3px] ring-rose-500/20",
};

/** "Ahora" que se refresca cada minuto (para los "hace X"). */
export function useAhora(cadaMs = 60_000): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs]);
  return ahora;
}

/** Última lectura del WMS + "Leer del WMS" (POST lineas: solo lee, 10-20 s). */
export function CabeceraLectura({
  datos,
  notificar,
  deshabilitado,
}: {
  datos: LineasGrtResponse;
  notificar: (n: NotificacionNueva) => void;
  /** Mientras corre una corrida no se relee (cambiaría la foto en medio). */
  deshabilitado: boolean;
}) {
  const leer = useLeerWms();
  const ahora = useAhora();
  const rep = datos.lineas.filter((l) => l.tipoOrden === "REP").length;
  const b2b = datos.lineas.length - rep;

  const onLeer = () => {
    leer.mutate(undefined, {
      onSuccess: (r) => {
        const extras: string[] = [];
        if (r.sinMarca > 0) extras.push(`${entero(r.sinMarca)} de sellers sin marca en el tablero (no se guardaron)`);
        if (r.rechazadas > 0) extras.push(`${entero(r.rechazadas)} descartadas por datos ilegibles`);
        notificar({
          tono: r.sinMarca > 0 || r.rechazadas > 0 ? "amber" : "emerald",
          titulo: `Lectura lista: ${entero(r.pendientes)} líneas pendientes (Reposición ${entero(r.porTipo.REP)} · B2B ${entero(r.porTipo.B2B)}) en ${r.segundos.toFixed(1)} s.`,
          detalle: extras.length > 0 ? `Líneas ${extras.join("; ")}.` : undefined,
        });
      },
      onError: (e) => notificar({ tono: "rose", titulo: "No se pudo leer del WMS", detalle: e.message }),
    });
  };

  const boton = (
    <button
      type="button"
      onClick={onLeer}
      disabled={leer.isPending || deshabilitado}
      aria-busy={leer.isPending}
      title={deshabilitado ? "Esperá a que termine la corrida para releer el WMS" : undefined}
      className={BOTON_PRIMARIO}
    >
      <RefreshCw aria-hidden className={cn("h-4 w-4", leer.isPending && "animate-spin")} strokeWidth={1.75} />
      {leer.isPending ? "Leyendo del WMS…" : "Leer del WMS"}
    </button>
  );

  if (datos.leidoEn === null) {
    return (
      <section className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-blue-500/40 bg-blue-500/5 px-6 py-10 text-center">
        <div className="rounded-xl bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
          <DatabaseZap aria-hidden className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <div>
          <p className="font-semibold text-foreground">Todavía no se leyeron los pedidos del WMS</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Leé las líneas pendientes de Reposición y B2B para empezar a armar planes. Solo lee: no cambia nada en el WMS
            (tarda unos 10 a 20 segundos).
          </p>
        </div>
        {boton}
      </section>
    );
  }

  const tono = tonoLectura(datos.leidoEn, ahora);

  return (
    <section
      aria-label="Última lectura del WMS"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4 shadow-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", PUNTO[tono])} />
        <p className="text-muted-foreground">
          Última lectura del WMS:{" "}
          <span className="font-semibold text-foreground" title={datos.leidoEn}>
            {haceTexto(datos.leidoEn, ahora)}
          </span>
          {datos.leidoPor && <> (por {datos.leidoPor})</>}
        </p>
        <span className={cn(PILL, TONO.blue)}>
          Reposición <span className={NUM}>{entero(rep)}</span>
        </span>
        <span className={cn(PILL, TONO.teal)}>
          B2B <span className={NUM}>{entero(b2b)}</span>
        </span>
        <span className={cn(PILL, TONO.violet)} title="Líneas ocultas porque ya están en un plan cerrado o en una corrida">
          <Lock aria-hidden className="h-3 w-3" strokeWidth={1.75} />
          <span className={NUM}>{entero(datos.reservadas)}</span> reservadas en planes
        </span>
        {datos.enRevision > 0 && (
          <span className={cn(PILL, TONO.amber)} title="Líneas ocultas porque su pedido está en revisión (ver la lista En revisión)">
            <CirclePause aria-hidden className="h-3 w-3" strokeWidth={1.75} />
            <span className={NUM}>{entero(datos.enRevision)}</span> {datos.enRevision === 1 ? "línea" : "líneas"} en revisión
            {datos.enRevision === 1 ? " oculta" : " ocultas"}
          </span>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        {boton}
        {leer.isPending && <p className="text-xs text-muted-foreground">Solo lee el WMS · 10 a 20 s</p>}
      </div>
      {tono === "rose" && !leer.isPending && (
        <Aviso tono="amber" className="w-full">
          La lectura tiene varias horas: conviene volver a leer antes de armar planes.
        </Aviso>
      )}
    </section>
  );
}
