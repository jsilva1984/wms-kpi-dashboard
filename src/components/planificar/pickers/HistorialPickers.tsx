"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, History, Info } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { BotonExcel } from "@/components/carga-inicial/PartesCI";
import { ErrorCarga } from "@/components/noecom/Estados";
import { entero, ETIQUETA, fechaHora, NUM, PILL, TONO } from "@/components/planificar/comunes";
import {
  AYUDA_PICKERS_PISO,
  columnasPisos,
  diasEntre,
  ESTILO_REGLA,
  fechaDia,
  pickersDePiso,
  rangoPorDefecto,
} from "@/components/planificar/pickers/comunes";
import { HistorialPickersSkeleton } from "@/components/planificar/pickers/PickersSkeleton";
import { useHistorialPickers } from "@/hooks/queries/usePickers";
import { descargarXlsx, escribirXlsx, type Celda, type Hoja } from "@/lib/productividad/escribirXlsx";
import { cn } from "@/lib/utils";
import { ETIQUETA_REGLA, MAX_DIAS_HISTORIAL, type RegistroAsignacion } from "@/schemas/planificacion/pickers";

const CLASE_FECHA =
  "h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground transition-colors duration-150 ease-out focus-visible:border-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/30";

/* ---------------- Excel ---------------- */

function construirHojas(registros: readonly RegistroAsignacion[]): Hoja[] {
  const pisos: Celda[][] = [
    [
      "Fecha",
      "Asignado en",
      "Asignado por",
      "Picking ID",
      "Ola",
      "Agrupación",
      "Regla",
      "Tipo orden",
      "Unidades ola",
      "Pickers regla (ola)",
      "Pickers (ola)",
      "Corregido",
      "Piso",
      "Unidades piso",
      "Posiciones",
      "Contenedores",
      "Pickers regla (piso)",
      "Pickers WMS (piso)",
    ],
  ];
  const reparto: Celda[][] = [["Fecha", "Picking ID", "Ola", "Agrupación", "Piso", "Pasillo", "Unidades", "Picker"]];

  for (const r of registros) {
    const base: Celda[] = [
      { fecha: r.fecha },
      fechaHora(r.asignadoEn),
      r.asignadoPor,
      r.pickingId,
      r.olaNombre,
      r.agrupacionNombre,
      ETIQUETA_REGLA[r.regla],
      r.tipoOrden,
      r.unidades,
      r.pickersRegla,
      r.pickers,
      r.corregido ? "Sí" : "No",
    ];
    if (r.pisos.length === 0) pisos.push(base);
    for (const p of r.pisos) {
      pisos.push([...base, p.piso, p.unidades, p.posiciones, p.contenedores, p.pickersRegla, p.pickersWms]);
    }
    for (const a of r.repartoWms) {
      reparto.push([{ fecha: r.fecha }, r.pickingId, r.olaNombre, r.agrupacionNombre, a.piso, a.pasillo, a.unidades, a.pickerNumero]);
    }
  }

  return [
    {
      nombre: "Pickers por piso",
      filas: pisos,
      anchos: [12, 18, 18, 11, 28, 24, 10, 10, 12, 12, 10, 10, 6, 12, 11, 12, 12, 12],
      autofiltro: true,
    },
    { nombre: "Reparto WMS", filas: reparto, anchos: [12, 11, 28, 24, 6, 8, 10, 8], autofiltro: true },
  ];
}

/* ---------------- Resumen por día ---------------- */

interface Dia {
  fecha: string;
  olas: number;
  unidades: number;
  pickers: number;
  porPiso: Map<number, number>;
}

function resumenPorDia(registros: readonly RegistroAsignacion[]): Dia[] {
  const m = new Map<string, Dia>();
  for (const r of registros) {
    let d = m.get(r.fecha);
    if (!d) {
      d = { fecha: r.fecha, olas: 0, unidades: 0, pickers: 0, porPiso: new Map() };
      m.set(r.fecha, d);
    }
    d.olas++;
    d.unidades += r.unidades;
    d.pickers += r.pickers;
    for (const p of r.pisos) d.porPiso.set(p.piso, (d.porPiso.get(p.piso) ?? 0) + pickersDePiso(p));
  }
  return [...m.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

function ResumenDias({ dias, pisos }: { dias: readonly Dia[]; pisos: readonly number[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card shadow-xs">
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 pb-2 text-left text-sm font-semibold text-foreground">Resumen por día</caption>
        <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="px-3 py-2">
              Fecha
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Olas
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Unidades
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Pickers
            </th>
            {pisos.map((p) => (
              <th key={p} scope="col" className="px-3 py-2 text-right whitespace-nowrap" title={AYUDA_PICKERS_PISO}>
                <span className="inline-flex items-center gap-1">
                  Piso {p}
                  <Info aria-hidden className="h-3 w-3" strokeWidth={1.75} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d.fecha} className="border-t border-border/60">
              <td className={cn(NUM, "px-3 py-1.5 font-semibold whitespace-nowrap text-foreground")}>{fechaDia(d.fecha)}</td>
              <td className={cn(NUM, "px-3 py-1.5 text-right font-semibold text-violet-600 dark:text-violet-400")}>{entero(d.olas)}</td>
              <td className={cn(NUM, "px-3 py-1.5 text-right text-emerald-600 dark:text-emerald-400")}>{entero(d.unidades)}</td>
              <td className={cn(NUM, "px-3 py-1.5 text-right font-bold text-blue-600 dark:text-blue-400")}>{entero(d.pickers)}</td>
              {pisos.map((p) => {
                const n = d.porPiso.get(p) ?? 0;
                return (
                  <td key={p} className={cn(NUM, "px-3 py-1.5 text-right", n > 0 ? "text-foreground" : "text-muted-foreground/60")}>
                    {n > 0 ? entero(n) : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
        Pickers por piso: {AYUDA_PICKERS_PISO.charAt(0).toLowerCase() + AYUDA_PICKERS_PISO.slice(1)} La suma por piso puede no
        coincidir con el total de la ola.
      </p>
    </div>
  );
}

/* ---------------- Registros ---------------- */

function Reparto({ registro }: { registro: RegistroAsignacion }) {
  const filas = [...registro.repartoWms].sort((a, b) => a.pickerNumero - b.pickerNumero || a.piso - b.piso || (a.pasillo ?? 0) - (b.pasillo ?? 0));
  return (
    <div className="flex flex-col gap-1 px-3 py-2">
      <span className={ETIQUETA}>Reparto del WMS</span>
      <table className="w-auto text-xs">
        <thead className="text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="py-1 pr-4 text-right">
              Picker
            </th>
            <th scope="col" className="py-1 pr-4 text-right">
              Piso
            </th>
            <th scope="col" className="py-1 pr-4 text-right">
              Pasillo
            </th>
            <th scope="col" className="py-1 pr-4 text-right">
              Unidades
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((a, i) => (
            <tr key={i} className="border-t border-border/50">
              <td className={cn(NUM, "py-1 pr-4 text-right font-semibold text-violet-600 dark:text-violet-400")}>#{a.pickerNumero}</td>
              <td className={cn(NUM, "py-1 pr-4 text-right")}>{a.piso}</td>
              <td className={cn(NUM, "py-1 pr-4 text-right")}>{a.pasillo ?? "—"}</td>
              <td className={cn(NUM, "py-1 pr-4 text-right text-emerald-600 dark:text-emerald-400")}>{entero(a.unidades)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablaRegistros({ registros, pisos }: { registros: readonly RegistroAsignacion[]; pisos: readonly number[] }) {
  const [abiertos, setAbiertos] = useState<ReadonlySet<number>>(() => new Set());
  const columnas = 9 + pisos.length;
  const alternar = (id: number) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card shadow-xs">
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 pb-2 text-left text-sm font-semibold text-foreground">
          Asignaciones <span className={cn(NUM, "font-normal text-muted-foreground")}>({entero(registros.length)})</span>
        </caption>
        <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="w-8 px-2 py-2">
              <span className="sr-only">Reparto</span>
            </th>
            <th scope="col" className="px-3 py-2">
              Fecha / hora
            </th>
            <th scope="col" className="px-3 py-2">
              Quién
            </th>
            <th scope="col" className="px-3 py-2">
              Ola
            </th>
            <th scope="col" className="px-3 py-2">
              Agrupación
            </th>
            <th scope="col" className="px-3 py-2">
              Regla
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              U.
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Pickers
            </th>
            {pisos.map((p) => (
              <th key={p} scope="col" className="px-3 py-2 text-right" title={AYUDA_PICKERS_PISO}>
                P{p}
              </th>
            ))}
            <th scope="col" className="px-3 py-2">
              <span className="sr-only">Tipo de orden</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {registros.map((r) => {
            const abierto = abiertos.has(r.id);
            const conReparto = r.repartoWms.length > 0;
            return (
              <Fragment key={r.id}>
                <tr className={cn("border-t border-border/60", abierto && "bg-violet-500/[0.04]")}>
                  <td className="px-2 py-1.5">
                    {conReparto && (
                      <button
                        type="button"
                        onClick={() => alternar(r.id)}
                        aria-expanded={abierto}
                        aria-label={abierto ? `Ocultar el reparto de ${r.olaNombre}` : `Ver el reparto del WMS de ${r.olaNombre}`}
                        title="Reparto del WMS"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-violet-600 transition-colors duration-150 ease-out hover:bg-violet-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-400"
                      >
                        {abierto ? (
                          <ChevronDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                        ) : (
                          <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                    )}
                  </td>
                  <td className={cn(NUM, "px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground")}>{fechaHora(r.asignadoEn)}</td>
                  <td className="px-3 py-1.5 text-xs whitespace-nowrap text-foreground">{r.asignadoPor ?? "—"}</td>
                  <td className={cn(NUM, "px-3 py-1.5 font-semibold whitespace-nowrap text-foreground")}>{r.olaNombre}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap text-foreground">{r.agrupacionNombre ?? "—"}</td>
                  <td className="px-3 py-1.5">
                    <span className={cn(PILL, ESTILO_REGLA[r.regla].pill)}>{ETIQUETA_REGLA[r.regla]}</span>
                  </td>
                  <td className={cn(NUM, "px-3 py-1.5 text-right text-emerald-600 dark:text-emerald-400")}>{entero(r.unidades)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    <span className={cn(NUM, "font-bold text-blue-600 dark:text-blue-400")}>{entero(r.pickers)}</span>
                    {r.corregido && (
                      <span className={cn(PILL, TONO.violet, "ml-1.5")} title={`La regla daba ${r.pickersRegla}`}>
                        corregido
                      </span>
                    )}
                  </td>
                  {pisos.map((p) => {
                    const piso = r.pisos.find((x) => x.piso === p);
                    const n = piso ? pickersDePiso(piso) : 0;
                    return (
                      <td
                        key={p}
                        className={cn(NUM, "px-3 py-1.5 text-right", n > 0 ? "text-foreground" : "text-muted-foreground/60")}
                        title={piso ? `${entero(piso.unidades)} u. · regla ${piso.pickersRegla} · WMS ${piso.pickersWms ?? "—"}` : undefined}
                      >
                        {n > 0 ? entero(n) : "—"}
                      </td>
                    );
                  })}
                  <td className="px-3 py-1.5 text-xs text-muted-foreground">{r.tipoOrden ?? ""}</td>
                </tr>
                {abierto && conReparto && (
                  <tr className="bg-violet-500/[0.04]">
                    <td />
                    <td colSpan={columnas - 1}>
                      <Reparto registro={r} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Pestaña Historial ---------------- */

/** Planeamiento › Asignar pickers › Historial: asignaciones registradas por rango de fechas (AR). */
export function HistorialPickers() {
  const idDesde = useId();
  const idHasta = useId();
  const [rango, setRango] = useState(rangoPorDefecto);
  const { desde, hasta } = rango;

  const problema =
    desde === "" || hasta === ""
      ? "Elegí las dos fechas."
      : desde > hasta
        ? "La fecha desde no puede ser posterior a la fecha hasta."
        : diasEntre(desde, hasta) > MAX_DIAS_HISTORIAL
          ? `El rango puede tener hasta ${MAX_DIAS_HISTORIAL} días.`
          : null;

  const historialQ = useHistorialPickers(desde, hasta, problema === null);
  const registros = useMemo(() => historialQ.data?.registros ?? [], [historialQ.data]);
  const pisos = useMemo(() => columnasPisos(registros.flatMap((r) => r.pisos.map((p) => p.piso))), [registros]);
  const dias = useMemo(() => resumenPorDia(registros), [registros]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={idDesde} className={ETIQUETA}>
              Desde
            </label>
            <input
              id={idDesde}
              type="date"
              value={desde}
              max={hasta || undefined}
              onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))}
              className={cn(CLASE_FECHA, NUM)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={idHasta} className={ETIQUETA}>
              Hasta
            </label>
            <input
              id={idHasta}
              type="date"
              value={hasta}
              min={desde || undefined}
              onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))}
              className={cn(CLASE_FECHA, NUM)}
            />
          </div>
          <button
            type="button"
            onClick={() => setRango(rangoPorDefecto())}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-violet-700 transition-colors duration-150 ease-out hover:bg-violet-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-300"
          >
            <CalendarDays aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Últimos 7 días
          </button>
        </div>
        <BotonExcel
          titulo="Una fila por ola y piso, y el reparto del WMS en otra hoja"
          deshabilitado={registros.length === 0 || historialQ.isPlaceholderData}
          armar={async () => {
            const bytes = await escribirXlsx(construirHojas(registros));
            descargarXlsx(bytes, `asignacion_pickers_${desde}_a_${hasta}.xlsx`);
          }}
        />
      </div>

      {problema && (
        <Aviso tono="amber" role="alert">
          {problema}
        </Aviso>
      )}

      {historialQ.isError && (
        <ErrorCarga
          error={historialQ.error}
          onReintentar={() => void historialQ.refetch()}
          reintentando={historialQ.isFetching}
          titulo="No se pudo cargar el historial de pickers"
        />
      )}

      {problema === null && !historialQ.data && !historialQ.isError && <HistorialPickersSkeleton />}

      {historialQ.data && (
        <div
          className={cn("flex flex-col gap-6 transition-opacity duration-150 ease-out", historialQ.isPlaceholderData && "opacity-60")}
          aria-busy={historialQ.isFetching}
        >
          {registros.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-card px-6 py-12 text-center">
              <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
                <History aria-hidden className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p className="max-w-md text-sm text-muted-foreground">No hay asignaciones registradas en este rango.</p>
            </div>
          ) : (
            <>
              <ResumenDias dias={dias} pisos={pisos} />
              <TablaRegistros registros={registros} pisos={pisos} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
