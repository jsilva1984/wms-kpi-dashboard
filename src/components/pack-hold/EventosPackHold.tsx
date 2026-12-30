"use client";

import { useMemo, useState } from "react";
import { Aviso } from "@/components/admin/primitivas";
import { BotonExportar } from "@/components/expedicion/compartidosHistorico";
import { NUM } from "@/components/expedicion/comunes";
import { BotonLimpiar, BusquedaFiltro, MostrarMas, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";
import { fechaHora, PILL, TONO } from "@/components/planificar/comunes";
import { useEventosPackHold } from "@/hooks/queries/usePackHold";
import { fmtEntero } from "@/lib/format";
import {
  CATEGORIA_DE,
  CATEGORIAS_EVENTO,
  diaArchivo,
  ETIQUETA_CATEGORIA,
  ETIQUETA_EVENTO,
  excelEventos,
  filtrarEventos,
  FILTROS_EVENTOS_VACIOS,
  usuarioDe,
  type CategoriaEvento,
  type FiltrosEventos,
} from "@/lib/pack-hold/vista";
import { cn } from "@/lib/utils";
import { DIAS_EVENTOS, type Evento } from "@/schemas/pack-hold/packHold";

const PASO = 100;
const TD = "px-3 py-2.5 align-top";
const OPCIONES_CATEGORIA = CATEGORIAS_EVENTO.map((c) => ({ valor: c, etiqueta: ETIQUETA_CATEGORIA[c] }));

const TONO_CATEGORIA: Record<CategoriaEvento, string> = {
  rack: TONO.violet,
  planes: TONO.blue,
  picking: TONO.teal,
  configuracion: TONO.amber,
};

function Codigo({ valor }: { valor: string | number | null }) {
  return (
    <td className={cn(TD, NUM, "whitespace-nowrap", valor === null ? "text-muted-foreground" : "text-foreground")}>
      {valor ?? "—"}
    </td>
  );
}

function Fila({ evento: e }: { evento: Evento }) {
  return (
    <tr className={cn(FILA_CLASS, !e.ok && "bg-rose-500/5")}>
      <td className={cn(TD, NUM, "whitespace-nowrap text-foreground")}>{fechaHora(e.en)}</td>
      <td className={TD}>
        <span className={cn(PILL, TONO_CATEGORIA[CATEGORIA_DE[e.tipo]])}>{ETIQUETA_EVENTO[e.tipo]}</span>
      </td>
      <Codigo valor={e.guia} />
      <Codigo valor={e.contenedor} />
      <Codigo valor={e.posicion} />
      <Codigo valor={e.plan} />
      <td className={cn(TD, "whitespace-nowrap text-foreground")}>{usuarioDe(e)}</td>
      <td className={cn(TD, "min-w-56")}>
        <span className={cn(PILL, e.ok ? TONO.emerald : TONO.rose)}>{e.ok ? "OK" : "Rechazado"}</span>
        {e.mensaje && <span className="mt-1 block text-xs text-muted-foreground">{e.mensaje}</span>}
      </td>
    </tr>
  );
}

export function EventosPackHold() {
  const query = useEventosPackHold();
  const [filtros, setFiltros] = useState<FiltrosEventos>(FILTROS_EVENTOS_VACIOS);
  const [visibles, setVisibles] = useState(PASO);
  const { data } = query;
  const filas = useMemo(() => filtrarEventos(data?.eventos ?? [], filtros), [data, filtros]);

  if (query.isPending) return <PackHoldSkeleton />;

  const hayFiltros = filtros.texto !== "" || filtros.categoria !== "" || filtros.soloRechazados;
  const filtrar = (cambio: Partial<FiltrosEventos>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setVisibles(PASO);
  };
  const limpiar = () => filtrar(FILTROS_EVENTOS_VACIOS);

  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los eventos"
        />
      )}
      {data && (
        <>
          <PanelFiltros>
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <BusquedaFiltro
                etiqueta="Buscar"
                valor={filtros.texto}
                onCambiar={(texto) => filtrar({ texto })}
                placeholder="Guía, contenedor, posición, plan, usuario…"
                className="lg:col-span-2"
              />
              <SelectFiltro
                etiqueta="Categoría"
                valor={filtros.categoria}
                onCambiar={(categoria) => filtrar({ categoria })}
                opciones={OPCIONES_CATEGORIA}
                textoTodos="Todas"
              />
              <label className="flex h-9 cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={filtros.soloRechazados}
                  onChange={(e) => filtrar({ soloRechazados: e.target.checked })}
                  className="h-4 w-4 accent-violet-500"
                />
                Solo rechazados
              </label>
              <div>
                <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
              </div>
            </div>
          </PanelFiltros>

          {data.truncado && (
            <Aviso tono="amber" role="status">
              Hay más eventos de los que se pueden mostrar: ves los{" "}
              <span className={NUM}>{fmtEntero.format(data.eventos.length)}</span> más nuevos.
            </Aviso>
          )}

          <section
            aria-label="Eventos de Pack and Hold"
            className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
              <p role="status" className="text-sm text-muted-foreground">
                <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
                {filas.length === 1 ? "evento" : "eventos"}
                {hayFiltros && (
                  <>
                    {" "}
                    de <span className={NUM}>{fmtEntero.format(data.eventos.length)}</span>
                  </>
                )}
              </p>
              <BotonExportar
                armar={() => excelEventos(filas)}
                archivo={`pack_hold_eventos_${diaArchivo(query.dataUpdatedAt)}.xlsx`}
                deshabilitado={filas.length === 0}
              />
            </div>
            {filas.length === 0 ? (
              <EstadoVacio
                mensaje={
                  hayFiltros
                    ? "No hay eventos que coincidan con los filtros."
                    : `No hay eventos en los últimos ${DIAS_EVENTOS} días.`
                }
                onLimpiar={hayFiltros ? limpiar : undefined}
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className={cn(TABLA_CLASS, "min-w-[1080px]")}>
                    <thead>
                      <tr>
                        <Th>Hora</Th>
                        <Th>Evento</Th>
                        <Th>Guía</Th>
                        <Th>Contenedor</Th>
                        <Th>Posición</Th>
                        <Th>Plan</Th>
                        <Th>Usuario</Th>
                        <Th>Resultado</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.slice(0, visibles).map((e) => (
                        <Fila key={e.id} evento={e} />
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
        </>
      )}
    </div>
  );
}
