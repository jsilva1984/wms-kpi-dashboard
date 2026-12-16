"use client";

import { useId, useState } from "react";
import { Clock, FileSpreadsheet as Sheet, History, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, Confirmacion } from "@/components/admin/primitivas";
import { CAMPO_CLASS } from "@/components/noecom/controles";
import { ImportarSeguimientoBoton } from "@/components/seguimiento/ImportarSeguimientoDialog";
import { ProgresoWms } from "@/components/seguimiento/ProgresoWms";
import { entero, etiquetaImportacion, fechaHora, NUM } from "@/components/seguimiento/comunes";
import { useActualizarEstados, useEliminarImportacion } from "@/hooks/queries/useSeguimiento";
import { cn } from "@/lib/utils";
import type { Importacion } from "@/schemas/seguimiento/seguimiento";

/** Historial + "Importar Excel" + "Actualizar estados" + hojas y fecha de estados. */
export function BarraSeguimiento({
  importaciones,
  actual,
  seleccion,
  puedeImportar,
  puedeEliminar,
  onVista,
  onEliminada,
  cargando,
}: {
  importaciones: readonly Importacion[];
  actual: Importacion;
  /** Valor del selector (la elegida, aunque todavía se esté cargando). */
  seleccion: string;
  puedeImportar: boolean;
  /** remanentes.seguimiento_eliminar */
  puedeEliminar: boolean;
  /** Después de eliminar: volver a la última importación. */
  onEliminada: () => void;
  /** Cambia la importación mostrada. */
  onVista: (id: string) => void;
  /** Se está trayendo otra importación del historial. */
  cargando: boolean;
}) {
  const idSelector = useId();
  const actualizar = useActualizarEstados({ onVista });
  const eliminar = useEliminarImportacion({ onEliminada });
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const hojas = Object.entries(actual.hojas);

  return (
    <section
      aria-label="Importación"
      className="flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label
            htmlFor={idSelector}
            className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            <History aria-hidden className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
            Importación
            {cargando && (
              <Loader2 aria-label="Cargando" className="h-3.5 w-3.5 animate-spin text-blue-500" strokeWidth={1.75} />
            )}
          </label>
          <select
            id={idSelector}
            value={seleccion}
            onChange={(e) => {
              actualizar.reset();
              onVista(e.target.value);
            }}
            disabled={actualizar.isPending}
            className={cn(CAMPO_CLASS, "w-full max-w-xl")}
          >
            {importaciones.map((i) => (
              <option key={i.id} value={i.id}>
                {etiquetaImportacion(i)}
              </option>
            ))}
          </select>
        </div>
        {(puedeImportar || puedeEliminar) && (
          <div className="flex flex-wrap items-center gap-2">
            {puedeImportar && (
              <ImportarSeguimientoBoton onImportado={onVista} deshabilitado={actualizar.isPending || eliminar.isPending} />
            )}
            {puedeImportar && (
            <button
              type="button"
              onClick={() => actualizar.mutate(actual.id)}
              disabled={actualizar.isPending}
              aria-busy={actualizar.isPending}
              title="Vuelve a consultar en el WMS el predespacho y el despacho de cada contenedor"
              className={cn(BOTON_SECUNDARIO, "border-violet-500/40 hover:border-violet-500 hover:bg-violet-500/10")}
            >
              <RefreshCw
                aria-hidden
                className={cn("h-4 w-4 text-violet-500", actualizar.isPending && "animate-spin")}
                strokeWidth={1.75}
              />
              {actualizar.isPending ? "Actualizando…" : "Actualizar estados"}
            </button>
            )}
            {puedeEliminar && (
              <button
                type="button"
                onClick={() => {
                  eliminar.reset();
                  setConfirmarBorrado(true);
                }}
                disabled={actualizar.isPending || eliminar.isPending}
                title="Elimina esta importación y sus contenedores"
                className={cn(BOTON_SECUNDARIO, "border-rose-500/40 text-rose-700 hover:border-rose-500 hover:bg-rose-500/10 dark:text-rose-300")}
              >
                <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Eliminar importación
              </button>
            )}
          </div>
        )}
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <Sheet aria-hidden className="h-4 w-4 text-emerald-500" strokeWidth={1.75} />
        {hojas.length === 0
          ? "Sin hojas"
          : hojas.map(([nombre, n], i) => (
              <span key={nombre} className="inline-flex items-center gap-1">
                {i > 0 && <span aria-hidden className="mr-1">·</span>}
                <span className="font-medium text-foreground">{nombre}</span>
                <span className={cn(NUM, "font-semibold text-emerald-600 dark:text-emerald-400")}>{entero(n)}</span>
              </span>
            ))}
        <span aria-hidden className="text-border">|</span>
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
          {actual.estadosEn ? (
            <>
              Estados al <span className={cn(NUM, "font-semibold text-foreground")}>{fechaHora(actual.estadosEn)}</span>
            </>
          ) : (
            "Estados sin consultar"
          )}
        </span>
        {actual.importadoPor && (
          <>
            <span aria-hidden className="text-border">|</span>
            <span>
              Importó <span className="font-medium text-foreground">{actual.importadoPor}</span>
            </span>
          </>
        )}
      </p>

      {actualizar.isPending && <ProgresoWms texto="Consultando el WMS (predespacho y despacho)…" />}
      {eliminar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => eliminar.reset()}>
          {eliminar.error.message}
        </Aviso>
      )}
      <Confirmacion
        abierto={confirmarBorrado}
        titulo="Eliminar importación"
        mensaje={
          <>
            Se elimina <span className="font-semibold text-foreground">{actual.archivo}</span> (
            <span className={NUM}>{entero(actual.contenedores)}</span> contenedores) del historial. No se puede deshacer; las
            asociaciones de locales a clientes se conservan.
          </>
        }
        textoConfirmar="Eliminar"
        pendiente={eliminar.isPending}
        onConfirmar={() =>
          eliminar.mutate(actual.id, {
            onSuccess: () => setConfirmarBorrado(false),
          })
        }
        onCancelar={() => setConfirmarBorrado(false)}
      />
      {actualizar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
          {actualizar.error.message}
        </Aviso>
      )}
    </section>
  );
}
