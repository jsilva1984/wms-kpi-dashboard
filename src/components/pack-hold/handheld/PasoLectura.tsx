"use client";

import Link from "next/link";
import { CheckCircle2, CloudOff, LoaderCircle, OctagonX, RotateCcw, type LucideIcon } from "lucide-react";

import { NUM } from "@/components/expedicion/comunes";
import { TACTIL_TEAL } from "@/components/expedicion/control/estilos";
import type { AvisoLectura, Parte } from "@/lib/pack-hold/handheld";
import { cn } from "@/lib/utils";

const TONOS: Record<AvisoLectura["tono"], { caja: string; icono: LucideIcon }> = {
  ok: { caja: "bg-emerald-700 text-white", icono: CheckCircle2 },
  rechazo: { caja: "bg-rose-600 text-white", icono: OctagonX },
  falla: { caja: "bg-amber-400 text-amber-950", icono: CloudOff },
};

function Partes({ partes }: { partes: readonly Parte[] }) {
  return partes.map((p, i) =>
    typeof p === "string" ? (
      <span key={i}>{p}</span>
    ) : (
      <span key={i} className={cn(NUM, "break-all")}>
        {p.cod}
      </span>
    )
  );
}

interface PasoLecturaProps {
  paso: 1 | 2;
  /** "Escaneá el contenedor". */
  consigna: string;
  /** Lo ya leído o lo que sigue. */
  children?: React.ReactNode;
  ocupado: boolean;
  aviso: AvisoLectura | null;
  /** null = no hay nada que reintentar. */
  onReintentar: (() => void) | null;
}

/** Qué escanear y cómo salió lo último. Queda pegado arriba aunque se baje por la lista. */
export function PasoLectura({ paso, consigna, children, ocupado, aviso, onReintentar }: PasoLecturaProps) {
  const tono = aviso && TONOS[aviso.tono];
  const Icono = tono?.icono;
  return (
    <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 bg-background px-4 py-2">
      <div
        aria-live="polite"
        aria-atomic="true"
        className="rounded-xl border border-l-4 border-blue-500/40 border-l-blue-500 bg-card px-4 py-3"
      >
        <p className="text-sm font-semibold text-blue-700 dark:text-blue-300">
          Paso <span className={NUM}>{paso}</span> de <span className={NUM}>2</span>
        </p>
        <p className="text-2xl leading-tight font-bold text-foreground">{consigna}</p>
        {children}
      </div>
      <div aria-live="assertive" aria-atomic="true">
        {ocupado ? (
          <p className="flex min-h-20 items-center gap-3 rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 text-xl font-bold text-blue-700 dark:text-blue-300">
            <LoaderCircle aria-hidden className="h-8 w-8 shrink-0 animate-spin" strokeWidth={1.75} />
            Procesando…
          </p>
        ) : (
          aviso &&
          tono &&
          Icono && (
            <div key={aviso.n} className={cn("flex min-h-20 items-center gap-3 rounded-xl px-4 py-3", tono.caja)}>
              <Icono aria-hidden className="h-9 w-9 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <p className="text-xl leading-snug font-bold break-words">
                  <Partes partes={aviso.titulo} />
                </p>
                {aviso.detalle.length > 0 && (
                  <p className="text-base leading-snug font-medium">
                    <Partes partes={aviso.detalle} />
                  </p>
                )}
              </div>
            </div>
          )
        )}
      </div>
      {!ocupado && onReintentar && (
        <button type="button" onClick={onReintentar} className={TACTIL_TEAL}>
          <RotateCcw aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Reintentar
        </button>
      )}
      {!ocupado && aviso?.sesionVencida && (
        <Link href="/login?next=/pack-hold/handheld" className={TACTIL_TEAL}>
          Iniciar sesión
        </Link>
      )}
    </div>
  );
}
