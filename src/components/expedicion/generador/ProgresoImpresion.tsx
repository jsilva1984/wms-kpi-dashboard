"use client";

import { Loader2, RotateCw } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { NUM, etiquetasTexto } from "@/components/expedicion/comunes";
import type { Envio } from "@/components/expedicion/generador/useImpresion";
import type { RenglonEtiqueta } from "@/lib/expedicion/generador";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TAMANOS_ETIQUETA } from "@/schemas/expedicion/generador";

export const primerCodigo = (hojas: readonly (readonly RenglonEtiqueta[])[]) => hojas[0]?.[0]?.codigo ?? "";
export const ultimoCodigo = (hojas: readonly (readonly RenglonEtiqueta[])[]) => hojas.at(-1)?.at(-1)?.codigo ?? "";

/** "001 a 190", o un solo código. */
export function RangoCodigos({
  hojas,
  className,
}: {
  hojas: readonly (readonly RenglonEtiqueta[])[];
  className?: string;
}) {
  const desde = primerCodigo(hojas);
  const hasta = ultimoCodigo(hojas);
  const clase = cn(NUM, "font-semibold break-all", className);
  return (
    <>
      <span className={clase}>{desde}</span>
      {hasta !== desde && (
        <>
          {" "}
          a <span className={clase}>{hasta}</span>
        </>
      )}
    </>
  );
}

const TONOS = {
  enviando: { barra: "bg-teal-500", fondo: "bg-teal-500/15" },
  ok: { barra: "bg-emerald-500", fondo: "bg-emerald-500/15" },
  error: { barra: "bg-rose-500", fondo: "bg-rose-500/15" },
} as const;

export function ProgresoImpresion({
  envio,
  puedeSeguir,
  onSeguir,
  onCerrar,
}: {
  envio: Envio;
  puedeSeguir: boolean;
  onSeguir: () => void;
  onCerrar: () => void;
}) {
  const { trabajo } = envio;
  const total = trabajo.hojas.length * trabajo.copias;
  const enviadas = envio.enviadas * trabajo.copias;
  const tono = TONOS[envio.fase];
  const restantes = trabajo.hojas.slice(envio.enviadas);

  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          {envio.fase === "enviando" && (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
          )}
          <span>
            Enviadas <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(enviadas)}</span> de{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(total)}</span> {etiquetasTexto(total)}
          </span>
        </span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{envio.impresora}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Etiquetas enviadas a la Zebra"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={enviadas}
        className={cn("h-2.5 overflow-hidden rounded-full", tono.fondo)}
      >
        <div
          className={cn("h-full origin-left rounded-full transition-transform duration-150 ease-out", tono.barra)}
          style={{ transform: `scaleX(${Math.max(enviadas / total, 0.02)})` }}
        />
      </div>

      {envio.fase === "ok" && (
        <Aviso tono="emerald" role="status" onCerrar={onCerrar}>
          {total === 1 ? "Se mandó" : "Se mandaron"} <span className={NUM}>{fmtEntero.format(total)}</span>{" "}
          {etiquetasTexto(total)} (<RangoCodigos hojas={trabajo.hojas} />) a {envio.impresora}.
        </Aviso>
      )}

      {envio.fase === "error" && (
        <Aviso tono="rose" role="alert" onCerrar={onCerrar}>
          <span className="block break-words whitespace-pre-wrap">{envio.mensaje}</span>
          <span className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSeguir}
              disabled={!puedeSeguir}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-white shadow-sm shadow-rose-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50"
            >
              <RotateCw aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              {enviadas > 0 ? (
                <span>
                  Seguir desde la <span className={NUM}>{fmtEntero.format(enviadas + 1)}</span>
                </span>
              ) : (
                "Volver a intentar"
              )}
            </button>
            <span className="text-xs font-normal">
              Faltan <RangoCodigos hojas={restantes} />, en {TAMANOS_ETIQUETA[trabajo.diseno.tamano].nombre}. Antes fijate cuál
              fue la última que salió.
            </span>
          </span>
        </Aviso>
      )}
    </div>
  );
}
