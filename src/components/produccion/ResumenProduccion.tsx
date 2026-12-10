"use client";

import { Boxes, CalendarDays, TrendingUp, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { KpiCard } from "@/components/kpis/KpiCard";
import {
  BotonLimpiar,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import {
  FILTRO_TODOS,
  FiltroRango,
  rangoDelFiltro,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th } from "@/components/noecom/TablaMetricas";
import { entero, fechaCorta, NUM, pct } from "@/components/noecom/util";
import { ResumenProduccionSkeleton } from "@/components/produccion/ProduccionSkeletons";
import { useResumenProduccion } from "@/hooks/queries/useProduccion";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaProduccion, FiltrosProduccion } from "@/schemas/produccion/produccion";

/* ---------------- Grupos de proceso (filtro en el cliente) ---------------- */

const GRUPOS_PROCESO = [
  { valor: "CARGA INICIAL", etiqueta: "CARGA INICIAL", tipos: ["CARGA INICIAL"] },
  { valor: "GUARDADO", etiqueta: "GUARDADO", tipos: ["GUARDADO"] },
  { valor: "REMANENTES", etiqueta: "REMANENTES", tipos: ["REMANENTES"] },
  { valor: "ECOM", etiqueta: "ECOM (Picking + Finishing)", tipos: ["PICKING ECOM", "FINISHING ECOM"] },
  { valor: "REPO", etiqueta: "REPO (Picking + Finishing)", tipos: ["PICKING REPO", "FINISHING REPO"] },
] as const;

const OPCIONES_PROCESO = GRUPOS_PROCESO.map((g) => ({ valor: g.valor, etiqueta: g.etiqueta }));

function tiposDelGrupo(valor: string): ReadonlySet<string> | null {
  const g = GRUPOS_PROCESO.find((x) => x.valor === valor);
  return g ? new Set<string>(g.tipos) : null;
}

/** Color del chip de cada proceso (paleta Industrial Vibrant). */
function claseProceso(tipo: string): string {
  switch (tipo) {
    case "CARGA INICIAL":
      return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300";
    case "GUARDADO":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "REMANENTES":
      return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    case "PICKING ECOM":
    case "FINISHING ECOM":
      return "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300";
    case "PICKING REPO":
    case "FINISHING REPO":
      return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
    default:
      return "border-border bg-muted/60 text-muted-foreground";
  }
}

const PASO_FILAS = 200;

/** Producción por Proceso (spec §8.2). El rango viaja al servidor; el proceso se filtra acá. */
export function ResumenProduccion() {
  const [fecha, setFechaEstado] = useState<FiltroFecha>(FILTRO_TODOS);
  const [proceso, setProcesoEstado] = useState("");
  const [visibles, setVisibles] = useState(PASO_FILAS);

  const setFecha = (f: FiltroFecha) => {
    setFechaEstado(f);
    setVisibles(PASO_FILAS);
  };
  const setProceso = (p: string) => {
    setProcesoEstado(p);
    setVisibles(PASO_FILAS);
  };

  const filtros = useMemo<FiltrosProduccion>(() => {
    const r = rangoDelFiltro(fecha);
    const f: FiltrosProduccion = {};
    if (r.desde) f.desde = r.desde;
    if (r.hasta) f.hasta = r.hasta;
    return f;
  }, [fecha]);

  const resumen = useResumenProduccion(filtros);
  const data = resumen.data;

  const semanas = useMemo(
    () => semanasConDatosDe(data?.fechasDisponibles ?? []),
    [data?.fechasDisponibles]
  );

  /** Total de cada fecha sobre TODOS los procesos (base de la participación). */
  const totalPorFecha = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of data?.filas ?? []) m.set(f.fecha, (m.get(f.fecha) ?? 0) + f.cantidad);
    return m;
  }, [data?.filas]);

  const filas = useMemo<FilaProduccion[]>(() => {
    const todas = data?.filas ?? [];
    const tipos = tiposDelGrupo(proceso);
    return tipos ? todas.filter((f) => tipos.has(f.tipoProceso)) : todas;
  }, [data?.filas, proceso]);

  const kpis = useMemo(() => {
    let cantidad = 0;
    let picoUsuarios = 0;
    const fechas = new Set<string>();
    for (const f of filas) {
      cantidad += f.cantidad;
      fechas.add(f.fecha);
      if (f.usuariosUnicos > picoUsuarios) picoUsuarios = f.usuariosUnicos;
    }
    return {
      cantidad,
      dias: fechas.size,
      promedio: fechas.size > 0 ? Math.round(cantidad / fechas.size) : 0,
      picoUsuarios,
    };
  }, [filas]);

  const hayFiltros = fecha.tipo !== "todos" || proceso !== "";

  const limpiar = () => {
    setFecha(FILTRO_TODOS);
    setProceso("");
  };

  if (resumen.isPending) return <ResumenProduccionSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={resumen.error ?? new Error("Sin datos")}
        onReintentar={() => void resumen.refetch()}
        reintentando={resumen.isFetching}
        titulo="No se pudo cargar Producción por Proceso"
      />
    );
  }

  const atenuado = resumen.isPlaceholderData && "opacity-60";
  const mostradas = filas.slice(0, visibles);

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango
          valor={fecha}
          onCambiar={setFecha}
          semanas={semanas}
          conFechaPuntual
          permitirTodos
        />
        <div className="flex flex-wrap items-end gap-3">
          <SelectFiltro
            etiqueta="Proceso"
            valor={proceso}
            onCambiar={setProceso}
            opciones={OPCIONES_PROCESO}
            textoTodos="Todos los procesos"
            className="min-w-60"
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          {resumen.isFetching && (
            <span role="status" className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Actualizando…
            </span>
          )}
        </div>
      </PanelFiltros>

      {resumen.isError && (
        <ErrorCarga
          error={resumen.error}
          onReintentar={() => void resumen.refetch()}
          reintentando={resumen.isFetching}
        />
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-4 transition-opacity duration-150 ease-out sm:grid-cols-2 xl:grid-cols-4",
          atenuado
        )}
      >
        <KpiCard title="Unidades procesadas" value={entero(kpis.cantidad)} icon={Boxes} />
        <KpiCard title="Días con datos" value={entero(kpis.dias)} unit="días" icon={CalendarDays} />
        <KpiCard
          title="Promedio diario"
          value={entero(kpis.promedio)}
          unit="u/día"
          icon={TrendingUp}
        />
        <KpiCard
          title="Pico de usuarios únicos"
          value={entero(kpis.picoUsuarios)}
          unit="en un proceso"
          icon={Users}
        />
      </div>

      <TablaContenedor
        titulo="Detalle por fecha y proceso"
        acento="violet"
        descripcion="Los usuarios únicos se cuentan dentro de la marca elegida."
      >
        {filas.length === 0 ? (
          <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
        ) : (
          <>
            <table
              className={cn(TABLA_CLASS, "transition-opacity duration-150 ease-out", atenuado)}
            >
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th>Tipo Proceso</Th>
                  <Th numerico>Cantidad</Th>
                  <Th numerico>Usuarios Únicos</Th>
                  <Th className="w-56">Participación del día</Th>
                </tr>
              </thead>
              <tbody>
                {hayFiltros && (
                  <tr className="border-b-2 border-violet-500/30 bg-violet-500/[0.06] font-semibold">
                    <th scope="row" colSpan={2} className="px-3 py-2.5 text-left">
                      <span className="inline-flex items-baseline gap-2">
                        <span className="text-xs font-bold tracking-wide text-violet-700 uppercase dark:text-violet-300">
                          Subtotal
                        </span>
                        <span className={cn(NUM, "text-xs font-medium text-muted-foreground")}>
                          {entero(filas.length)} filas
                        </span>
                      </span>
                    </th>
                    <td
                      className={cn(
                        NUM,
                        "whitespace-nowrap px-3 py-2.5 text-right text-violet-700 dark:text-violet-300"
                      )}
                    >
                      {entero(kpis.cantidad)}
                    </td>
                    <td className="px-3 py-2.5" />
                    <td className="px-3 py-2.5" />
                  </tr>
                )}
                {mostradas.map((f, i) => {
                  const nuevaFecha = i > 0 && mostradas[i - 1]?.fecha !== f.fecha;
                  const totalDia = totalPorFecha.get(f.fecha) ?? 0;
                  const part = totalDia > 0 ? (f.cantidad / totalDia) * 100 : 0;
                  return (
                    <tr
                      key={`${f.fecha}__${f.tipoProceso}`}
                      className={cn(FILA_CLASS, nuevaFecha && "border-t-2 border-t-border")}
                    >
                      <td className={cn(NUM, "whitespace-nowrap px-3 py-2 text-foreground")}>
                        {fechaCorta(f.fecha)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold tracking-wide",
                            claseProceso(f.tipoProceso)
                          )}
                        >
                          {f.tipoProceso}
                        </span>
                      </td>
                      <td
                        className={cn(
                          NUM,
                          "whitespace-nowrap px-3 py-2 text-right font-semibold text-foreground"
                        )}
                      >
                        {entero(f.cantidad)}
                      </td>
                      <td
                        className={cn(
                          NUM,
                          "whitespace-nowrap px-3 py-2 text-right text-violet-600 dark:text-violet-400"
                        )}
                      >
                        {entero(f.usuariosUnicos)}
                      </td>
                      <td className="px-3 py-2">
                        <BarraParticipacion valor={part} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <MostrarMas
              visibles={Math.min(visibles, filas.length)}
              total={filas.length}
              paso={PASO_FILAS}
              onMostrarMas={() => setVisibles((v) => v + PASO_FILAS)}
            />
          </>
        )}
      </TablaContenedor>

      <p className="text-xs text-muted-foreground">
        Los procesos que no están en el selector (p. ej. CONTEO CICLICO) solo se ven con &quot;Todos los procesos&quot;.
      </p>
    </div>
  );
}

/** Barra horizontal: % de la cantidad del día que aporta el proceso (sobre todos los procesos). */
function BarraParticipacion({ valor }: { valor: number }) {
  const ancho = Math.min(100, Math.max(0, valor));
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-violet-500/10">
        <div
          className="h-full origin-left rounded-full bg-violet-500 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${ancho / 100})` }}
        />
      </div>
      <span className={cn(NUM, "w-14 text-right text-xs text-muted-foreground")}>{pct(ancho)}</span>
    </div>
  );
}
