"use client";

import { useState } from "react";
import { Ban, Eye, Loader2, Lock, Pencil, Printer } from "lucide-react";
import { Dialogo } from "@/components/admin/primitivas";
import { TablaEnvios, TotalEnvios } from "@/components/expedicion/ArmarHoja";
import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { BOTON_ROSE_SUAVE, BOTON_TEAL_SUAVE, fechaCorta, NUM } from "@/components/expedicion/comunes";
import { BotonLimpiar, BusquedaFiltro, MostrarMas, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { useDetalleHoja } from "@/hooks/queries/useHojasRuta";
import { FILTROS_HOJAS_VACIOS, filtrarHojas, type FiltrosHojas } from "@/lib/expedicion/formHoja";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  codigoHoja,
  ETIQUETA_ESTADO_HOJA,
  EstadoHojaSchema,
  MAX_HOJAS,
  type EstadoHoja,
  type Hoja,
} from "@/schemas/expedicion/hojasRuta";

const PASO = 50;
const TD = "px-3 py-2.5 align-top";
const OPCIONES_ESTADO = EstadoHojaSchema.options.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO_HOJA[e] }));
const TONO_ESTADO: Record<EstadoHoja, string> = {
  borrador: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  impresa: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  anulada: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

/* ---------------- Ver ---------------- */

function DialogoVer({ hoja, onCerrar }: { hoja: Hoja | null; onCerrar: () => void }) {
  const query = useDetalleHoja(hoja?.id ?? null);
  return (
    <Dialogo
      abierto={hoja !== null}
      onCerrar={onCerrar}
      titulo={hoja ? codigoHoja(hoja.id) : ""}
      descripcion={
        hoja && (
          <>
            <NombreLocal local={hoja.local} /> · <span className={NUM}>{fechaCorta(hoja.fecha)}</span> ·{" "}
            {ETIQUETA_ESTADO_HOJA[hoja.estado]}
          </>
        )
      }
      acento="violet"
      ancho="3xl"
    >
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los envíos"
        />
      )}
      {query.isPending && (
        <div aria-busy="true" aria-label="Cargando envíos" className="h-32 animate-pulse rounded-lg bg-violet-500/10" />
      )}
      {query.data && (
        <>
          <TablaEnvios envios={query.data.envios} etiqueta="Envíos de la hoja" />
          <TotalEnvios envios={query.data.envios} />
        </>
      )}
    </Dialogo>
  );
}

/* ---------------- Fila ---------------- */

interface Acciones {
  onImprimir: (h: Hoja) => void;
  onModificar: (h: Hoja) => void;
  onAnular: (h: Hoja) => void;
}

function AccionesHoja({
  hoja: h,
  ocupado,
  imprimiendo,
  onImprimir,
  onModificar,
  onAnular,
  onVer,
}: Acciones & { hoja: Hoja; ocupado: boolean; imprimiendo: boolean; onVer: (h: Hoja) => void }) {
  const codigo = codigoHoja(h.id);
  const ver = (
    <button type="button" onClick={() => onVer(h)} aria-label={`Ver ${codigo}`} className={BOTON_TEAL_SUAVE}>
      <Eye aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
      Ver
    </button>
  );
  if (h.estado === "anulada") return ver;
  const textoImprimir = h.estado === "impresa" ? "Reimprimir" : "Imprimir";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => onImprimir(h)}
        disabled={ocupado}
        aria-busy={imprimiendo}
        aria-label={`${textoImprimir} ${codigo}`}
        className={BOTON_TEAL_SUAVE}
      >
        {imprimiendo ? (
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
        ) : (
          <Printer aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
        )}
        {imprimiendo ? "Imprimiendo…" : textoImprimir}
      </button>
      {ver}
      {h.bloqueo !== null ? (
        <span className="inline-flex max-w-56 items-start gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
          <Lock aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          {h.bloqueo}
        </span>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onModificar(h)}
            disabled={ocupado}
            aria-label={`Modificar ${codigo}`}
            className={BOTON_TEAL_SUAVE}
          >
            <Pencil aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Modificar
          </button>
          <button
            type="button"
            onClick={() => onAnular(h)}
            disabled={ocupado}
            aria-label={`Anular ${codigo}`}
            className={BOTON_ROSE_SUAVE}
          >
            <Ban aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Anular
          </button>
        </>
      )}
    </div>
  );
}

function Fila({ hoja: h, enEdicion, children }: { hoja: Hoja; enEdicion: boolean; children: React.ReactNode }) {
  const traslado = [h.transporte, h.patente, h.chofer].filter((v) => v !== null).join(" · ");
  return (
    <tr className={cn(FILA_CLASS, enEdicion && "bg-violet-500/10")}>
      <th scope="row" className={cn(TD, "text-left font-normal whitespace-nowrap")}>
        <CodigoHoja id={h.id} className="block text-foreground" />
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fechaCorta(h.fecha)}</span>
      </th>
      <td className={cn(TD, "min-w-52 text-foreground")}>
        <NombreLocal local={h.local} />
        {traslado && <span className="mt-0.5 block text-xs break-words text-muted-foreground">{traslado}</span>}
      </td>
      <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>
        <span className="block">
          <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(h.envios)}</span>{" "}
          {h.envios === 1 ? "envío" : "envíos"}
        </span>
        <span className="block">
          <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>{fmtEntero.format(h.bultos)}</span>{" "}
          {h.bultos === 1 ? "bulto" : "bultos"}
        </span>
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-semibold", TONO_ESTADO[h.estado])}>
          {ETIQUETA_ESTADO_HOJA[h.estado]}
        </span>
        {h.estado === "impresa" && h.impresaEn && (
          <span className="mt-0.5 block text-xs text-muted-foreground">
            <span className={NUM}>{fmtFechaHora.format(new Date(h.impresaEn))}</span>
            {h.impresaPor && <span className="block">{h.impresaPor}</span>}
          </span>
        )}
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <span className="block text-foreground">{h.creadaPor ?? "Sin usuario"}</span>
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fmtFechaHora.format(new Date(h.creadaEn))}</span>
      </td>
      <td className={TD}>
        {enEdicion ? (
          <span className="inline-flex h-8 items-center rounded-md bg-violet-500/15 px-2 text-xs font-semibold whitespace-nowrap text-violet-700 dark:text-violet-300">
            Modificando
          </span>
        ) : (
          children
        )}
      </td>
    </tr>
  );
}

/* ---------------- Tabla ---------------- */

export function TablaHojas({
  hojas,
  editandoId,
  imprimiendoId,
  ocupado,
  ...acciones
}: Acciones & {
  hojas: readonly Hoja[];
  /** La que está abierta en el formulario. */
  editandoId: number | null;
  imprimiendoId: number | null;
  /** Mientras se guarda, imprime o anula. */
  ocupado: boolean;
}) {
  const [filtros, setFiltros] = useState<FiltrosHojas>(FILTROS_HOJAS_VACIOS);
  const [visibles, setVisibles] = useState(PASO);
  const [viendo, setViendo] = useState<Hoja | null>(null);
  const filas = filtrarHojas(hojas, filtros);
  const hayFiltros = filtros.texto !== "" || filtros.estado !== "";

  const filtrar = (cambio: Partial<FiltrosHojas>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setVisibles(PASO);
  };
  const limpiar = () => filtrar(FILTROS_HOJAS_VACIOS);

  return (
    <div className="flex flex-col gap-4">
      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Buscar hoja"
            valor={filtros.texto}
            onCambiar={(texto) => filtrar({ texto })}
            placeholder="Local, HDR, transporte, patente, chofer…"
            className="lg:col-span-2"
          />
          <SelectFiltro
            etiqueta="Estado"
            valor={filtros.estado}
            onCambiar={(estado) => filtrar({ estado })}
            opciones={OPCIONES_ESTADO}
          />
          <div>
            <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          </div>
        </div>
      </PanelFiltros>

      <section
        aria-label="Hojas creadas"
        className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border/70 px-5 py-3">
          <h2 className="text-base font-semibold tracking-tight text-foreground">Hojas creadas</h2>
          <p role="status" className="text-sm text-muted-foreground">
            <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
            {filas.length === 1 ? "hoja" : "hojas"}
            {hojas.length >= MAX_HOJAS && (
              <>
                {" "}
                (se ven las últimas <span className={NUM}>{MAX_HOJAS}</span>)
              </>
            )}
          </p>
        </div>
        {filas.length === 0 ? (
          <EstadoVacio
            mensaje={hayFiltros ? "No hay hojas que coincidan con los filtros." : "Todavía no hay hojas creadas."}
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className={cn(TABLA_CLASS, "min-w-[1040px]")}>
                <thead>
                  <tr>
                    <Th>Hoja</Th>
                    <Th>Local</Th>
                    <Th>Envíos y bultos</Th>
                    <Th>Estado</Th>
                    <Th>Creada por</Th>
                    <Th>Acciones</Th>
                  </tr>
                </thead>
                <tbody>
                  {filas.slice(0, visibles).map((h) => (
                    <Fila key={h.id} hoja={h} enEdicion={h.id === editandoId}>
                      <AccionesHoja
                        {...acciones}
                        hoja={h}
                        ocupado={ocupado}
                        imprimiendo={h.id === imprimiendoId}
                        onVer={setViendo}
                      />
                    </Fila>
                  ))}
                </tbody>
              </table>
            </div>
            <MostrarMas
              visibles={Math.min(visibles, filas.length)}
              total={filas.length}
              paso={PASO}
              onMostrarMas={() => setVisibles((v) => v + PASO)}
            />
          </>
        )}
      </section>

      <DialogoVer hoja={viendo} onCerrar={() => setViendo(null)} />
    </div>
  );
}
