"use client";

import { useState } from "react";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import { BOTON_TEAL_SUAVE, NUM } from "@/components/expedicion/comunes";
import { BotonLimpiar, BusquedaFiltro, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import {
  FILTROS_INTERLOCALES_VACIOS,
  filtrarInterlocales,
  type FiltrosInterlocales,
} from "@/lib/expedicion/formInterlocal";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_MARCA,
  ETIQUETA_TIPO_ENVIO,
  MARCAS_INTERLOCAL,
  type Interlocal,
  type Local,
} from "@/schemas/expedicion/interlocales";

const OPCIONES_MARCA = MARCAS_INTERLOCAL.map((m) => ({ valor: m, etiqueta: ETIQUETA_MARCA[m] }));
const ETIQUETAS_VISIBLES = 3;
const TD = "px-3 py-2.5 align-top";

/** "2026-01-05" → "05/01/2026". */
const fechaCorta = (dia: string) => dia.split("-").reverse().join("/");

function NombreLocal({ local }: { local: Local }) {
  return (
    <span>
      <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{local.codigo}</span> {local.nombre}
    </span>
  );
}

/** Un código por renglón: cortados por el guion no se leen. */
function Codigos({ codigos, className }: { codigos: readonly string[]; className?: string }) {
  return (
    <span className={cn("block", className)}>
      {codigos.map((c) => (
        <span key={c} className="block whitespace-nowrap">
          {c}
        </span>
      ))}
    </span>
  );
}

function ListaEtiquetas({ etiquetas }: { etiquetas: readonly string[] }) {
  if (etiquetas.length === 0) return <span className="text-xs text-amber-700 dark:text-amber-300">Sin etiquetas</span>;
  const clase = cn(NUM, "text-xs text-muted-foreground");
  if (etiquetas.length <= ETIQUETAS_VISIBLES) return <Codigos codigos={etiquetas} className={clase} />;
  return (
    <details className={clase}>
      <summary className="cursor-pointer rounded-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
        {etiquetas[0]} y {etiquetas.length - 1} más
      </summary>
      <Codigos codigos={etiquetas.slice(1)} />
    </details>
  );
}

function Fila({
  interlocal: i,
  enEdicion,
  onModificar,
  onEliminar,
}: {
  interlocal: Interlocal;
  enEdicion: boolean;
  onModificar: (i: Interlocal) => void;
  onEliminar?: (i: Interlocal) => void;
}) {
  return (
    <tr className={cn(FILA_CLASS, enEdicion && "bg-violet-500/10")}>
      <th scope="row" className={cn(TD, "text-left font-normal whitespace-nowrap")}>
        <span className={cn(NUM, "block font-semibold text-foreground")}>{i.movimiento}</span>
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fechaCorta(i.fecha)}</span>
        {i.remito && i.remito !== i.movimiento && (
          <span className="block text-xs text-muted-foreground">
            Remito <span className={NUM}>{i.remito}</span>
          </span>
        )}
      </th>
      <td className={cn(TD, "min-w-64 text-foreground")}>
        <span className="flex flex-wrap items-center gap-x-1.5">
          <NombreLocal local={i.origen} />
          <ArrowRight aria-label="a" className="h-3.5 w-3.5 shrink-0 text-teal-500" strokeWidth={1.75} />
          <NombreLocal local={i.destino} />
        </span>
        {i.observaciones && <span className="mt-0.5 block text-xs break-words text-muted-foreground">{i.observaciones}</span>}
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <span className="block font-medium text-violet-700 dark:text-violet-300">
          {i.marca ? ETIQUETA_MARCA[i.marca] : "Sin marca"}
        </span>
        <span className="block text-xs text-muted-foreground">{ETIQUETA_TIPO_ENVIO[i.tipo]}</span>
      </td>
      <td className={cn(TD, "max-w-72")}>
        <span className={cn(NUM, "block font-semibold text-blue-600 dark:text-blue-400")}>{fmtEntero.format(i.bultos)}</span>
        <ListaEtiquetas etiquetas={i.etiquetas} />
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <span className="block text-foreground">{i.creadoPor ?? "Sin usuario"}</span>
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fmtFechaHora.format(new Date(i.creadoEn))}</span>
      </td>
      <td className={TD}>
        {enEdicion ? (
          <span className="inline-flex h-8 items-center rounded-md bg-violet-500/15 px-2 text-xs font-semibold whitespace-nowrap text-violet-700 dark:text-violet-300">
            Modificando
          </span>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onModificar(i)}
              aria-label={`Modificar el movimiento ${i.movimiento}`}
              className={BOTON_TEAL_SUAVE}
            >
              <Pencil aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Modificar
            </button>
            {onEliminar && (
              <button
                type="button"
                onClick={() => onEliminar(i)}
                aria-label={`Eliminar el movimiento ${i.movimiento}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-300"
              >
                <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                Eliminar
              </button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

export function TablaInterlocales({
  interlocales,
  editandoId,
  onModificar,
  onEliminar,
}: {
  interlocales: readonly Interlocal[];
  /** El que está abierto en el formulario. */
  editandoId: number | null;
  onModificar: (i: Interlocal) => void;
  /** Sin permiso para eliminar, no se pasa. */
  onEliminar?: (i: Interlocal) => void;
}) {
  const [filtros, setFiltros] = useState<FiltrosInterlocales>(FILTROS_INTERLOCALES_VACIOS);
  const filas = filtrarInterlocales(interlocales, filtros);
  const hayFiltros = filtros.texto !== "" || filtros.marca !== "";
  const limpiar = () => setFiltros(FILTROS_INTERLOCALES_VACIOS);

  return (
    <div className="flex flex-col gap-4">
      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={filtros.texto}
            onCambiar={(texto) => setFiltros((f) => ({ ...f, texto }))}
            placeholder="Local, movimiento, remito, etiqueta…"
            className="lg:col-span-2"
          />
          <SelectFiltro
            etiqueta="Marca"
            valor={filtros.marca}
            onCambiar={(marca) => setFiltros((f) => ({ ...f, marca }))}
            opciones={OPCIONES_MARCA}
            textoTodos="Todas"
          />
          <div>
            <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          </div>
        </div>
      </PanelFiltros>

      <section
        aria-label="Interlocales pendientes"
        className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
      >
        <p role="status" className="border-b border-border/70 px-5 py-3 text-sm text-muted-foreground">
          <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
          {filas.length === 1 ? "interlocal pendiente" : "interlocales pendientes"}
          {hayFiltros && (
            <>
              {" "}
              de <span className={NUM}>{fmtEntero.format(interlocales.length)}</span>
            </>
          )}
        </p>
        {filas.length === 0 ? (
          <EstadoVacio
            mensaje={hayFiltros ? "No hay interlocales que coincidan con los filtros." : "No hay interlocales pendientes."}
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={cn(TABLA_CLASS, "min-w-[1040px]")}>
              <thead>
                <tr>
                  <Th>Movimiento</Th>
                  <Th>Origen y destino</Th>
                  <Th>Marca y tipo</Th>
                  <Th>Bultos</Th>
                  <Th>Registrado por</Th>
                  <Th>Acciones</Th>
                </tr>
              </thead>
              <tbody>
                {filas.map((i) => (
                  <Fila
                    key={i.id}
                    interlocal={i}
                    enEdicion={i.id === editandoId}
                    onModificar={onModificar}
                    onEliminar={onEliminar}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
