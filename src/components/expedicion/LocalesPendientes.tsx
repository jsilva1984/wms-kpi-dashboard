"use client";

import { useId, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { NombreLocal } from "@/components/expedicion/compartidos";
import { BOTON_TEAL_SUAVE, NUM, TARJETA } from "@/components/expedicion/comunes";
import { BusquedaFiltro, SelectFiltro } from "@/components/noecom/controles";
import { EstadoVacio } from "@/components/noecom/Estados";
import {
  codigoFueraDeLista,
  FILTROS_LOCALES_VACIOS,
  filtrarLocales,
  opcionesGrupo,
  type FiltrosLocales,
} from "@/lib/expedicion/formHoja";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LocalPendiente } from "@/schemas/expedicion/hojasRuta";

export function LocalesPendientes({
  locales,
  elegido,
  deshabilitado,
  onElegir,
}: {
  locales: readonly LocalPendiente[];
  /** Código del local abierto para armar una hoja nueva. */
  elegido: string | null;
  /** Mientras se guarda o imprime. */
  deshabilitado: boolean;
  onElegir: (codigo: string) => void;
}) {
  const idTitulo = useId();
  const [filtros, setFiltros] = useState<FiltrosLocales>(FILTROS_LOCALES_VACIOS);
  const visibles = filtrarLocales(locales, filtros);
  const hayFiltros = filtros.texto !== "" || filtros.grupo !== "";
  const codigo = codigoFueraDeLista(locales, filtros.texto);

  return (
    <section aria-labelledby={idTitulo} className={cn(TARJETA, "min-w-0 border-t-teal-500")}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={idTitulo} className="flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
          <MapPin aria-hidden className="h-4.5 w-4.5 text-teal-500" strokeWidth={1.75} />
          Locales con envíos
        </h2>
        <span role="status" className={cn(NUM, "text-sm font-semibold text-muted-foreground")}>
          {fmtEntero.format(visibles.length)}
          <span className="sr-only"> locales en la lista</span>
        </span>
      </div>

      <BusquedaFiltro
        etiqueta="Buscar local"
        valor={filtros.texto}
        onCambiar={(texto) => setFiltros((f) => ({ ...f, texto }))}
        placeholder="Código o nombre…"
      />
      <SelectFiltro
        etiqueta="Grupo de clientes"
        valor={filtros.grupo}
        onCambiar={(grupo) => setFiltros((f) => ({ ...f, grupo }))}
        opciones={opcionesGrupo(locales)}
      />

      {codigo !== null && (
        <button
          type="button"
          onClick={() => onElegir(codigo)}
          disabled={deshabilitado}
          className={cn(BOTON_TEAL_SUAVE, "h-10 text-sm")}
        >
          <Search aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          <span>
            Buscar envíos del <span className={NUM}>{codigo}</span>
          </span>
        </button>
      )}

      {visibles.length > 0 ? (
        <ul aria-labelledby={idTitulo} className="-mx-2 flex max-h-96 flex-col gap-1 overflow-y-auto px-2 py-1 lg:max-h-[36rem]">
          {visibles.map((l) => {
            const activo = l.codigo === elegido;
            return (
              <li key={l.codigo}>
                <button
                  type="button"
                  aria-pressed={activo}
                  onClick={() => onElegir(l.codigo)}
                  disabled={deshabilitado}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm text-foreground transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:cursor-not-allowed disabled:opacity-60",
                    activo
                      ? "border-teal-500 bg-teal-500/15"
                      : "border-border/60 bg-background hover:border-teal-500/40 hover:bg-teal-500/5"
                  )}
                >
                  <span className="min-w-0 break-words">
                    <NombreLocal local={l} />
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <span className={cn(NUM, "text-sm font-semibold text-blue-600 dark:text-blue-400")}>
                      {fmtEntero.format(l.bultos)}
                    </span>{" "}
                    {l.bultos === 1 ? "bulto" : "bultos"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        codigo === null && (
          <EstadoVacio
            mensaje={hayFiltros ? "No hay locales que coincidan con los filtros." : "No hay locales con envíos."}
            onLimpiar={hayFiltros ? () => setFiltros(FILTROS_LOCALES_VACIOS) : undefined}
          />
        )
      )}
    </section>
  );
}
