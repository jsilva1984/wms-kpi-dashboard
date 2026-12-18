"use client";

import { useId } from "react";
import { ChevronDown, Loader2, PlugZap, RefreshCw, RotateCw, TriangleAlert } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import { BOTON_TEAL, ETIQUETA, LINK_TEAL, NUM } from "@/components/expedicion/comunes";
import { etiquetaImpresora } from "@/components/exportaciones/ImprimirZebra";
import type { ImpresoraZebra } from "@/hooks/useImpresoraZebra";
import { cn } from "@/lib/utils";

/**
 * Bloque de conexión con la Zebra (conectar / buscando / error + ayuda / selector + estado). Mismo patrón que
 * `ImprimirZebra` de Exportaciones, con el tema teal de Expedición. El estado vive en `useImpresoraZebra`.
 */

function AyudaConexion() {
  const pasos = [
    <>
      Usá una PC conectada a la red <span className="font-semibold text-foreground">WiFi-Handheld</span> (las Zebra solo se ven
      desde ahí).
    </>,
    <>
      Tené <span className="font-semibold text-foreground">Zebra Browser Print</span> instalado y abierto (ícono junto al
      reloj de Windows).
    </>,
    <>
      Permití el <span className="font-semibold text-foreground">“Acceso a la red local”</span> para este sitio: candado de
      la barra de direcciones → Configuración del sitio → Acceso a la red local → Permitir. Después, Reintentar.
    </>,
  ];
  return (
    <details className="group rounded-lg border border-teal-500/30 bg-teal-500/5 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 font-semibold text-teal-700 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-teal-300 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden
          className="h-4 w-4 -rotate-90 transition-transform duration-150 ease-out group-open:rotate-0"
          strokeWidth={1.75}
        />
        ¿Cómo lo soluciono?
      </summary>
      <ol className="flex flex-col gap-2 px-3 pb-3">
        {pasos.map((p, i) => (
          <li key={i} className="flex items-start gap-2 text-muted-foreground">
            <span
              className={cn(
                NUM,
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-teal-500/15 text-xs font-bold text-teal-700 dark:text-teal-300"
              )}
            >
              {i + 1}
            </span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function EstadoImpresora({ zebra }: { zebra: ImpresoraZebra }) {
  const { estado, leyendoEstado, error } = zebra;
  let caja: string;
  let contenido: React.ReactNode;
  if (leyendoEstado) {
    caja = "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300";
    contenido = (
      <>
        <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" strokeWidth={1.75} />
        Leyendo el estado…
      </>
    );
  } else if (estado?.lista) {
    caja = "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    contenido = (
      <>
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
        Lista
      </>
    );
  } else {
    caja = "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    const texto = estado
      ? estado.problemas.length > 0
        ? `No está lista: ${estado.problemas.join(", ")}`
        : "No está lista"
      : (error ?? "Estado desconocido");
    contenido = (
      <>
        <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="min-w-0 break-words">{texto}</span>
      </>
    );
  }

  return (
    <div className="flex items-stretch gap-2">
      <div
        role="status"
        aria-live="polite"
        className={cn("flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold", caja)}
      >
        {contenido}
      </div>
      <button
        type="button"
        onClick={() => void zebra.refrescarEstado()}
        disabled={leyendoEstado}
        aria-label="Refrescar el estado de la impresora"
        title="Refrescar el estado"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg border border-border bg-card text-teal-700 transition-colors duration-150 ease-out hover:border-teal-500/40 hover:bg-teal-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-60 dark:text-teal-300"
      >
        <RefreshCw aria-hidden className={cn("h-4 w-4", leyendoEstado && "animate-spin")} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/** `deshabilitado`: mientras se imprime no se cambia de impresora ni se vuelve a buscar. */
export function ConexionZebra({ zebra, deshabilitado = false }: { zebra: ImpresoraZebra; deshabilitado?: boolean }) {
  const idSelect = useId();

  if (zebra.fase === "inactivo") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          Desde una PC en <span className="font-semibold text-foreground">WiFi-Handheld</span> con{" "}
          <span className="font-semibold text-foreground">Zebra Browser Print</span>. La primera vez el navegador pide
          permiso de acceso a la red local: aceptalo.
        </p>
        <button type="button" onClick={() => void zebra.conectar()} className={BOTON_TEAL}>
          <PlugZap aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Conectar con la Zebra
        </button>
      </div>
    );
  }

  if (zebra.fase === "buscando") {
    return (
      <div
        role="status"
        className="inline-flex w-fit items-center gap-2 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-2 text-sm font-semibold text-teal-700 dark:text-teal-300"
      >
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
        Buscando Zebra Browser Print y las impresoras…
      </div>
    );
  }

  if (zebra.fase === "error" || !zebra.elegida) {
    return (
      <div className="flex flex-col gap-3">
        <Aviso tono="rose" role="alert">
          <span className="break-words whitespace-pre-wrap">{zebra.error ?? "No se pudo conectar con la Zebra."}</span>
        </Aviso>
        <AyudaConexion />
        <button
          type="button"
          onClick={() => void zebra.conectar()}
          disabled={deshabilitado}
          className={cn(BOTON_SECUNDARIO, "w-fit")}
        >
          <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={idSelect} className={ETIQUETA}>
          Impresora
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id={idSelect}
            value={zebra.elegida.uid}
            onChange={(e) => void zebra.elegir(e.target.value)}
            disabled={deshabilitado}
            className={cn(INPUT_CLASS, "max-w-sm min-w-0 flex-1 focus-visible:border-teal-500 focus-visible:ring-teal-500/30")}
          >
            {zebra.impresoras.map((d) => (
              <option key={d.uid} value={d.uid}>
                {etiquetaImpresora(d)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void zebra.conectar()} disabled={deshabilitado} className={LINK_TEAL}>
            Volver a buscar
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className={ETIQUETA}>Estado</span>
        <EstadoImpresora zebra={zebra} />
      </div>
    </div>
  );
}
