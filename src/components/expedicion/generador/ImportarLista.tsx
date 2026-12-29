"use client";

import { useId, useState, type ChangeEvent } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { BOTON_TEAL_SUAVE, NUM } from "@/components/expedicion/comunes";
import { mensajeDe } from "@/components/expedicion/generador/formulario";
import { fmtEntero } from "@/lib/format";
import { listaDeTabla } from "@/lib/expedicion/generador";
import { esXlsx, leerLibroXlsx } from "@/lib/maestros/leerXlsx";
import { cn } from "@/lib/utils";
import type { DatosLista } from "@/schemas/expedicion/generador";

export interface ListaLeida {
  archivo: string;
  columnas: string[];
  filas: string[][];
}

async function leerLista(archivo: File): Promise<ListaLeida> {
  if (!esXlsx(archivo)) throw new Error("Elegí un Excel .xlsx.");
  let hojas: Awaited<ReturnType<typeof leerLibroXlsx>>;
  try {
    hojas = await leerLibroXlsx(await archivo.arrayBuffer());
  } catch {
    throw new Error("No se pudo leer el Excel. Abrilo, guardalo de nuevo como .xlsx y volvé a elegirlo.");
  }
  const hoja = hojas.find((h) => h.filas.some((f) => f.some((c) => c.trim())));
  if (!hoja) throw new Error("El Excel está vacío.");
  return { archivo: archivo.name, ...listaDeTabla(hoja.filas) };
}

/** Elegir o reemplazar el Excel de la lista. */
export function ImportarLista({ lista, onLeida }: { lista: DatosLista | null; onLeida: (l: ListaLeida) => void }) {
  const id = useId();
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const elegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setLeyendo(true);
    setError(null);
    try {
      onLeida(await leerLista(archivo));
    } catch (err) {
      setError(mensajeDe(err));
    }
    setLeyendo(false);
  };

  const input = (
    <input
      id={id}
      type="file"
      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      className="sr-only"
      onChange={(e) => void elegir(e)}
      disabled={leyendo}
    />
  );
  const icono = (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
      {leyendo ? (
        <Loader2 aria-hidden className="h-5 w-5 animate-spin" strokeWidth={1.75} />
      ) : (
        <FileSpreadsheet aria-hidden className="h-5 w-5" strokeWidth={1.75} />
      )}
    </span>
  );

  return (
    <div className="flex flex-col gap-2">
      {lista ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-teal-500/30 bg-teal-500/5 p-3">
          {icono}
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold text-foreground" title={lista.archivo}>
              {lista.archivo}
            </p>
            <p className="text-xs text-muted-foreground">
              <span className={NUM}>{fmtEntero.format(lista.filas.length)}</span> {lista.filas.length === 1 ? "fila" : "filas"}
            </p>
          </div>
          <label
            htmlFor={id}
            className={cn(
              BOTON_TEAL_SUAVE,
              "cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-teal-500",
              leyendo && "pointer-events-none opacity-50"
            )}
          >
            <Upload aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            {leyendo ? "Leyendo…" : "Reemplazar lista"}
            {input}
          </label>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-teal-500/30 bg-teal-500/5 p-3 transition-colors duration-150 ease-out hover:border-teal-500/60 hover:bg-teal-500/10 has-focus-visible:ring-2 has-focus-visible:ring-teal-500"
        >
          {icono}
          <span className="min-w-0 text-sm">
            <span className="block font-semibold text-foreground">{leyendo ? "Leyendo…" : "Elegí el Excel con la lista"}</span>
            <span className="block text-xs text-muted-foreground">Un .xlsx con los títulos en la primera fila.</span>
          </span>
          {input}
        </label>
      )}
      {error && (
        <Aviso tono="rose" role="alert" onCerrar={() => setError(null)}>
          {error}
        </Aviso>
      )}
    </div>
  );
}
