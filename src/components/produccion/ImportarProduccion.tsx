"use client";

import { CalendarDays, CheckCircle2, CloudDownload, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { CAMPO_CLASS, EtiquetaFiltro } from "@/components/noecom/controles";
import { entero, fechaCorta } from "@/components/noecom/util";
import { IngestaApiError } from "@/hooks/queries/useIngesta";
import { diasEnRango, partirRango, useImportarProduccion } from "@/hooks/queries/useProduccion";
import { useSesion } from "@/hooks/queries/useSesion";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { rangoUltimosDias } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import {
  DIAS_MAX_IMPORTAR,
  DIAS_MAX_POR_IMPORTACION,
  type RangoProduccion,
} from "@/schemas/produccion/produccion";

/** Valida el formulario; devuelve el mensaje del primer problema o null. */
function validar(desde: string, hasta: string, hoy: string): string | null {
  if (!desde || !hasta) return "Elegí la fecha desde y la fecha hasta.";
  if (desde > hasta) return "La fecha desde no puede ser posterior a la fecha hasta.";
  if (hasta > hoy) return "La fecha hasta no puede ser posterior a hoy.";
  if (diasEnRango(desde, hasta) > DIAS_MAX_IMPORTAR) {
    return `El rango no puede superar ${DIAS_MAX_IMPORTAR} días.`;
  }
  return null;
}

function mensajeError(e: Error): React.ReactNode {
  if (e instanceof IngestaApiError) {
    if (e.codigo === "EN_CURSO") {
      return "Ya hay una lectura de Producción en curso (otra importación o \"Actualizar desde WMS\"). Esperá a que termine y volvé a intentar.";
    }
    if (e.codigo === "MUY_PRONTO" && e.reintentarEnSeg !== undefined) {
      return (
        <>
          {e.message} Podés reintentar en{" "}
          <span className={NUM_CLASS}>{entero(e.reintentarEnSeg)}</span> s.
        </>
      );
    }
  }
  return e.message || "Error de comunicación.";
}

/** Importar Producción desde el WMS por rango de fechas (sin Excel). */
export function ImportarProduccion() {
  const hoy = hoyArgentina();
  const idDesde = useId();
  const idHasta = useId();
  const [desde, setDesde] = useState(() => rangoUltimosDias(DIAS_MAX_POR_IMPORTACION).desde);
  const [hasta, setHasta] = useState(hoy);
  const [confirmando, setConfirmando] = useState(false);

  const importar = useImportarProduccion();
  const sesion = useSesion();
  const esAdmin = sesion.data?.esAdmin === true;
  const { progreso } = importar;

  const problema = validar(desde, hasta, hoy);
  const rango: RangoProduccion | null = problema ? null : { desde, hasta };
  const dias = rango ? diasEnRango(rango.desde, rango.hasta) : 0;
  const tramos = rango ? partirRango(rango).length : 0;
  const ocupado = importar.isPending;

  const porcentaje =
    progreso && progreso.totalTramos > 0
      ? (progreso.tramosCompletados / progreso.totalTramos) * 100
      : 0;

  const resultado = importar.data;
  const sellers = resultado?.sellersDesconocidos ?? [];

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
            <CloudDownload aria-hidden className="h-5 w-5 text-violet-500" strokeWidth={1.75} />
            Importar productividad desde el WMS
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Lee del WMS la productividad por marca de esos días y reemplaza lo que haya cargado
            para esas fechas. Cada tramo de{" "}
            <span className={NUM_CLASS}>{DIAS_MAX_POR_IMPORTACION}</span> días tarda hasta 2
            minutos. Máximo <span className={NUM_CLASS}>{DIAS_MAX_IMPORTAR}</span> días por
            importación.
          </p>
        </div>

        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (rango && !ocupado) setConfirmando(true);
          }}
        >
          <CampoFecha
            id={idDesde}
            etiqueta="Fecha desde"
            valor={desde}
            max={hoy}
            disabled={ocupado}
            onCambiar={setDesde}
          />
          <CampoFecha
            id={idHasta}
            etiqueta="Fecha hasta"
            valor={hasta}
            max={hoy}
            disabled={ocupado}
            onCambiar={setHasta}
          />
          <button
            type="submit"
            disabled={rango === null || ocupado}
            aria-busy={ocupado}
            className={BOTON_PRIMARIO}
          >
            {ocupado ? (
              <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <CloudDownload aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {ocupado ? "Importando…" : "Importar"}
          </button>
          {rango && !ocupado && (
            <p className="pb-2 text-xs text-muted-foreground">
              <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>{dias}</span>{" "}
              {dias === 1 ? "día" : "días"} ·{" "}
              <span className={cn(NUM_CLASS, "font-semibold text-violet-600 dark:text-violet-400")}>
                {tramos}
              </span>{" "}
              {tramos === 1 ? "tramo" : "tramos"}
            </p>
          )}
        </form>

        {problema && (
          <p role="alert" className="text-sm font-medium text-amber-700 dark:text-amber-300">
            {problema}
          </p>
        )}

        {progreso && (ocupado || importar.isError) && (
          <div aria-live="polite" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-foreground">
                {ocupado ? "Leyendo tramo " : "Se detuvo en el tramo "}
                <span className={NUM_CLASS}>{progreso.tramoActual}</span> de{" "}
                <span className={NUM_CLASS}>{progreso.totalTramos}</span>
                {progreso.tramo && (
                  <span className="text-muted-foreground">
                    {" ("}
                    <span className={NUM_CLASS}>
                      {fechaCorta(progreso.tramo.desde)} – {fechaCorta(progreso.tramo.hasta)}
                    </span>
                    {")"}
                  </span>
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                  {entero(progreso.filas)}
                </span>{" "}
                filas cargadas
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Progreso de la importación"
              aria-valuemin={0}
              aria-valuemax={progreso.totalTramos}
              aria-valuenow={progreso.tramosCompletados}
              className="h-2 w-full overflow-hidden rounded-full bg-violet-500/10"
            >
              <div
                className={cn(
                  "h-full origin-left rounded-full transition-transform duration-150 ease-out",
                  importar.isError ? "bg-rose-500" : "bg-violet-500"
                )}
                style={{ transform: `scaleX(${porcentaje / 100})` }}
              />
            </div>
            {ocupado && (
              <p className="text-xs text-muted-foreground">
                No cierres esta pestaña hasta que termine.
              </p>
            )}
          </div>
        )}
      </section>

      {importar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => importar.reset()}>
          <p className="font-semibold">No se pudo completar la importación</p>
          <p className="mt-0.5 font-normal">{mensajeError(importar.error)}</p>
          {progreso && progreso.tramosCompletados > 0 && (
            <p className="mt-1 font-normal">
              Se importaron{" "}
              <span className={NUM_CLASS}>{progreso.tramosCompletados}</span> de{" "}
              <span className={NUM_CLASS}>{progreso.totalTramos}</span> tramos (
              <span className={NUM_CLASS}>{entero(progreso.filas)}</span> filas) antes del error;
              esos días ya quedaron reemplazados.
            </p>
          )}
        </Aviso>
      )}

      {resultado && (
        <Aviso tono="emerald" role="status" onCerrar={() => importar.reset()}>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Importación terminada
          </span>
          <p className="mt-0.5 font-normal">
            <span className={NUM_CLASS}>{entero(resultado.filas)}</span> filas cargadas en{" "}
            <span className={NUM_CLASS}>{resultado.totalTramos}</span>{" "}
            {resultado.totalTramos === 1 ? "tramo" : "tramos"} (
            <span className={NUM_CLASS}>
              {fechaCorta(resultado.rango.desde)} – {fechaCorta(resultado.rango.hasta)}
            </span>
            ).{" "}
            <Link
              href="/produccion"
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              Ver el resumen
            </Link>
          </p>
        </Aviso>
      )}

      {sellers.length > 0 && (
        <Aviso tono="amber" role="status">
          Hay marcas del WMS sin dar de alta ({sellers.join(", ")}). Su productividad quedó en
          &apos;Sin seller&apos;.
          {esAdmin && (
            <>
              {" "}
              Dalas de alta en{" "}
              <Link
                href="/admin/marcas"
                className="font-semibold underline underline-offset-2 hover:opacity-80"
              >
                Administración → Marcas
              </Link>
              .
            </>
          )}
        </Aviso>
      )}

      <Dialogo
        abierto={confirmando}
        onCerrar={() => setConfirmando(false)}
        titulo="Importar productividad"
        acento="violet"
      >
        {rango && (
          <p className="text-sm text-muted-foreground">
            Se va a leer del WMS la productividad por marca del{" "}
            <span className={cn(NUM_CLASS, "text-foreground")}>{fechaCorta(rango.desde)}</span> al{" "}
            <span className={cn(NUM_CLASS, "text-foreground")}>{fechaCorta(rango.hasta)}</span> (
            <span className={NUM_CLASS}>{dias}</span> {dias === 1 ? "día" : "días"},{" "}
            <span className={NUM_CLASS}>{tramos}</span> {tramos === 1 ? "tramo" : "tramos"}) y
            reemplazar lo cargado para esas fechas. Puede tardar hasta{" "}
            <span className={NUM_CLASS}>{tramos * 2}</span> minutos.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmando(false)}
            className={BOTON_SECUNDARIO}
            autoFocus
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={rango === null || ocupado}
            onClick={() => {
              setConfirmando(false);
              if (rango) {
                importar.reset();
                importar.mutate(rango);
              }
            }}
            className={BOTON_PRIMARIO}
          >
            <CloudDownload aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Importar
          </button>
        </div>
      </Dialogo>
    </div>
  );
}

function CampoFecha({
  id,
  etiqueta,
  valor,
  max,
  disabled,
  onCambiar,
}: {
  id: string;
  etiqueta: string;
  valor: string;
  max: string;
  disabled: boolean;
  onCambiar: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <EtiquetaFiltro htmlFor={id}>{etiqueta}</EtiquetaFiltro>
      <div className="relative">
        <CalendarDays
          aria-hidden
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-violet-500"
        />
        <input
          id={id}
          type="date"
          required
          value={valor}
          max={max}
          disabled={disabled}
          onChange={(e) => onCambiar(e.target.value)}
          className={cn(
            CAMPO_CLASS,
            "w-auto pl-8 font-mono tabular-nums tracking-tight disabled:opacity-60"
          )}
        />
      </div>
    </div>
  );
}
