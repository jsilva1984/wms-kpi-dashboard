"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Clock, Database, OctagonPause, RefreshCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, NUM_CLASS } from "@/components/admin/primitivas";
import { BarraProductividadSkeleton } from "@/components/productividad/ProductividadSkeletons";
import { IngestaApiError } from "@/hooks/queries/useIngesta";
import {
  useActualizarProductividad,
  useEstadoProductividad,
  type ProgresoProductividad,
} from "@/hooks/queries/useProductividad";
import { useSesion } from "@/hooks/queries/useSesion";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";
import { DIAS_PARA_CONFIRMAR } from "@/schemas/productividad/productividad";

/* ---------------- Reloj del cliente ---------------- */

/** "Ahora" redondeado a `intervaloMs` (timer local, sin pedir nada al servidor). SSR → 0. */
function useAhora(intervaloMs: number): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const id = window.setInterval(onChange, intervaloMs);
      return () => window.clearInterval(id);
    },
    [intervaloMs]
  );
  const getSnapshot = useCallback(
    () => Math.floor(Date.now() / intervaloMs) * intervaloMs,
    [intervaloMs]
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}

/* ---------------- Helpers ---------------- */

/** 'YYYY-MM-DD' → 'DD/MM/AAAA'. */
function ddmmaaaa(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d ?? "??"}/${m ?? "??"}/${a ?? "????"}`;
}

/** 'YYYY-MM-DD' → 'DD/MM'. */
function ddmm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d ?? "??"}/${m ?? "??"}`;
}

/** Segundos → "menos de un minuto" / "N min". */
function demoraTexto(segundos: number): string {
  if (segundos < 60) return "menos de un minuto";
  return `${fmtEntero.format(Math.ceil(segundos / 60))} min`;
}

type Tono = "emerald" | "amber" | "rose";

const PUNTO: Record<Tono, string> = {
  emerald: "bg-emerald-500 ring-[3px] ring-emerald-500/20",
  amber: "bg-amber-500 ring-[3px] ring-amber-500/20",
  rose: "bg-rose-500 ring-[3px] ring-rose-500/20",
};

const CHIP: Record<Tono, string> = {
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
};

function tonoPendientes(n: number): Tono {
  if (n === 0) return "emerald";
  if (n <= 3) return "amber";
  return "rose";
}

const MS_AVISO_EXITO = 10_000;

const CAJA =
  "flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between";

/* ---------------- Subcomponentes ---------------- */

function SegundosDesde({ desde }: { desde: number }) {
  const ahora = useAhora(1_000);
  if (ahora === 0) return null;
  const seg = Math.max(0, Math.floor((ahora - desde) / 1_000));
  return <span className={cn(NUM_CLASS, "text-blue-600 dark:text-blue-400")}>{seg} s</span>;
}

/** Avance de la corrida propia: tramo, barra por días y tiempo restante estimado. */
function AvanceTramos({
  progreso,
  segundosPorDia,
}: {
  progreso: ProgresoProductividad;
  segundosPorDia: number;
}) {
  const ahora = useAhora(1_000);
  const p = progreso;
  const fraccion = p.diasTotales > 0 ? Math.min(1, p.diasHechos / p.diasTotales) : 0;
  // Con al menos un tramo medido se usa el ritmo real de esta corrida.
  const segPorDia = p.diasHechos > 0 ? p.msHastaUltimoTramo / 1_000 / p.diasHechos : segundosPorDia;
  const transcurrido = ahora === 0 ? 0 : Math.max(0, (ahora - p.iniciadoEn) / 1_000);
  const restante = Math.max(0, p.diasTotales * segPorDia - transcurrido);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-violet-600 dark:text-violet-400">
          Leyendo{" "}
          <span className={NUM_CLASS}>
            {ddmm(p.desde)}
            {p.hasta !== p.desde && <>–{ddmm(p.hasta)}</>}
          </span>{" "}
          · tramo <span className={NUM_CLASS}>{p.tramo}</span> de{" "}
          <span className={NUM_CLASS}>{p.totalTramos}</span>
        </span>
        <span aria-hidden>·</span>
        <span>
          <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
            {fmtEntero.format(p.diasHechos)}
          </span>{" "}
          de <span className={NUM_CLASS}>{fmtEntero.format(p.diasTotales)}</span> días
        </span>
        {ahora !== 0 && (
          <>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
              <Clock aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              {restante <= 0 ? "terminando…" : <>faltan aprox. {demoraTexto(restante)}</>}
            </span>
          </>
        )}
      </p>
      <div
        role="progressbar"
        aria-label="Días leídos"
        aria-valuemin={0}
        aria-valuemax={p.diasTotales}
        aria-valuenow={p.diasHechos}
        className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-blue-500/10"
      >
        <div
          className="h-full origin-left rounded-full bg-gradient-to-r from-blue-500 to-violet-500 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${fraccion})` }}
        />
      </div>
    </div>
  );
}

function UltimaActualizacion({ ultimaOk }: { ultimaOk: Ejecucion }) {
  const fin = new Date(ultimaOk.finalizadaEn ?? ultimaOk.iniciadaEn);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
      <Database aria-hidden className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
      Última actualización{" "}
      <span className={cn(NUM_CLASS, "text-foreground/80")}>{fmtFechaHora.format(fin)}</span>
      {ultimaOk.iniciadoPorEmail && <> · por {ultimaOk.iniciadoPorEmail}</>}
    </p>
  );
}

/* ---------------- Barra ---------------- */

/**
 * Estado de los días cargados de Productividad del CD + botón "Actualizar"
 * (lee del WMS solo los días cerrados pendientes, en tramos encadenados).
 */
export function ActualizarProductividadBarra() {
  const estadoQ = useEstadoProductividad();
  const sesion = useSesion();
  const actualizar = useActualizarProductividad();
  const [confirmando, setConfirmando] = useState(false);

  const { isSuccess: exitoso, submittedAt, reset } = actualizar;
  useEffect(() => {
    if (!exitoso) return;
    const id = window.setTimeout(() => reset(), MS_AVISO_EXITO);
    return () => window.clearTimeout(id);
  }, [exitoso, reset, submittedAt]);

  if (estadoQ.isPending) return <BarraProductividadSkeleton />;

  if (estadoQ.isError) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudo consultar el estado de Productividad del CD: {estadoQ.error.message}
      </Aviso>
    );
  }

  const estado = estadoQ.data;
  if (estado === null) return null;

  const { ultimaOk, enCurso, ultimoError, puedeActualizar, pendientes, segundosPorDia } = estado;
  const propia = actualizar.isPending;
  const ocupado = enCurso !== null || propia;
  const emailSesion = sesion.data?.email ?? null;
  const deOtro =
    !propia &&
    enCurso !== null &&
    enCurso.iniciadoPorEmail !== null &&
    emailSesion !== null &&
    enCurso.iniciadoPorEmail.toLowerCase() !== emailSesion.toLowerCase();

  const nPend = pendientes.length;
  const primerPend = pendientes[0];
  const ultimoPend = pendientes[nPend - 1];
  const tono = tonoPendientes(nPend);
  const progreso = propia ? actualizar.progreso : null;

  const arrancar = () => {
    setConfirmando(false);
    if (nPend === 0) return;
    actualizar.mutate(pendientes);
  };

  const pedirActualizar = () => {
    if (nPend >= DIAS_PARA_CONFIRMAR) setConfirmando(true);
    else arrancar();
  };

  const error = actualizar.error;
  const parcial = actualizar.progreso;
  const resultado = actualizar.data;

  return (
    <div className="flex flex-col gap-2">
      <section aria-label="Datos de Productividad del CD" className={CAJA}>
        <div aria-live="polite" className="flex min-w-0 flex-col gap-1.5">
          {ocupado ? (
            <div className="flex min-w-0 items-start gap-2.5">
              <RefreshCw
                aria-hidden
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-500"
                strokeWidth={1.75}
              />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-sm font-medium text-foreground">
                  {deOtro
                    ? `Actualizando (lo inició ${enCurso?.iniciadoPorEmail ?? "otra persona"})…`
                    : propia && actualizar.deteniendo
                      ? "Deteniendo después de este tramo…"
                      : "Actualizando desde el WMS…"}
                </p>
                {progreso ? (
                  <AvanceTramos progreso={progreso} segundosPorDia={segundosPorDia} />
                ) : (
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <span>{enCurso?.paso ?? "Iniciando…"}</span>
                    {enCurso && (
                      <>
                        <span aria-hidden>·</span>
                        <SegundosDesde desde={Date.parse(enCurso.iniciadaEn)} />
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                aria-hidden
                className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", PUNTO[tono])}
              />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-foreground">
                  {estado.ultimoDia ? (
                    <span>
                      Datos hasta el{" "}
                      <span className={cn(NUM_CLASS, "font-semibold text-blue-600 dark:text-blue-400")}>
                        {ddmmaaaa(estado.ultimoDia)}
                      </span>{" "}
                      ·{" "}
                      <span className={cn(NUM_CLASS, "font-semibold")}>
                        {fmtEntero.format(estado.diasCargados)}
                      </span>{" "}
                      {estado.diasCargados === 1 ? "día cargado" : "días cargados"}
                    </span>
                  ) : (
                    <span>Todavía no hay días cargados.</span>
                  )}
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-semibold",
                      CHIP[tono]
                    )}
                  >
                    {nPend === 0 ? (
                      "Al día"
                    ) : (
                      <>
                        <span className={NUM_CLASS}>{fmtEntero.format(nPend)}</span>
                        &nbsp;{nPend === 1 ? "día pendiente" : "días pendientes"}
                      </>
                    )}
                  </span>
                </p>
                {ultimaOk && <UltimaActualizacion ultimaOk={ultimaOk} />}
              </div>
            </div>
          )}
        </div>

        {puedeActualizar && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-auto">
            {propia && (
              <button
                type="button"
                onClick={actualizar.detener}
                disabled={actualizar.deteniendo || (progreso !== null && progreso.tramo >= progreso.totalTramos)}
                className={cn(
                  BOTON_SECUNDARIO,
                  "hover:border-amber-500/50 hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300"
                )}
              >
                <OctagonPause aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
                {actualizar.deteniendo ? "Se detiene al terminar el tramo" : "Detener después de este tramo"}
              </button>
            )}
            {nPend === 0 && !ocupado ? (
              <button type="button" disabled className={BOTON_PRIMARIO}>
                <CheckCircle2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Al día
              </button>
            ) : (
              <button
                type="button"
                onClick={pedirActualizar}
                disabled={ocupado || confirmando}
                aria-busy={ocupado}
                className={BOTON_PRIMARIO}
              >
                <RefreshCw
                  aria-hidden
                  className={cn("h-4 w-4", ocupado && "animate-spin")}
                  strokeWidth={1.75}
                />
                {ocupado ? "Actualizando…" : "Actualizar"}
              </button>
            )}
          </div>
        )}
      </section>

      {confirmando && !ocupado && primerPend && ultimoPend && (
        <div
          role="group"
          aria-label="Confirmar actualización"
          className="flex flex-col gap-3 rounded-xl border border-amber-500/40 border-l-4 border-l-amber-500 bg-amber-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-foreground">
            Faltan <span className={cn(NUM_CLASS, "font-semibold")}>{fmtEntero.format(nPend)}</span>{" "}
            días (del <span className={NUM_CLASS}>{ddmm(primerPend)}</span> al{" "}
            <span className={NUM_CLASS}>{ddmm(ultimoPend)}</span>) · demora aproximada{" "}
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              {demoraTexto(nPend * segundosPorDia)}
            </span>
          </p>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setConfirmando(false)} className={BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={arrancar} autoFocus className={BOTON_PRIMARIO}>
              <RefreshCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Actualizar
            </button>
          </div>
        </div>
      )}

      {error ? (
        <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
          {error.message}
          {error instanceof IngestaApiError && error.codigo === "EN_CURSO" && enCurso?.iniciadoPorEmail && (
            <> (lo inició {enCurso.iniciadoPorEmail})</>
          )}
          {error instanceof IngestaApiError &&
            error.codigo === "MUY_PRONTO" &&
            error.reintentarEnSeg !== undefined && (
              <>
                {" "}
                Podés reintentar en{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(error.reintentarEnSeg)}</span> s.
              </>
            )}
          {parcial && parcial.diasHechos > 0 && (
            <>
              {" "}
              Antes del error se cargaron{" "}
              <span className={NUM_CLASS}>{fmtEntero.format(parcial.diasHechos)}</span> de{" "}
              <span className={NUM_CLASS}>{fmtEntero.format(parcial.diasTotales)}</span> días.
            </>
          )}
        </Aviso>
      ) : (
        ultimoError &&
        !ocupado && (
          <Aviso tono="amber" role="status">
            La última actualización falló (
            <span className={NUM_CLASS}>
              {fmtFechaHora.format(new Date(ultimoError.finalizadaEn ?? ultimoError.iniciadaEn))}
            </span>
            ): {ultimoError.error ?? "error desconocido."}
          </Aviso>
        )
      )}

      {resultado &&
        (resultado.detenido ? (
          <Aviso tono="amber" role="status" onCerrar={() => actualizar.reset()}>
            Actualización detenida: se cargaron{" "}
            <span className={NUM_CLASS}>{fmtEntero.format(resultado.diasHechos)}</span> de{" "}
            <span className={NUM_CLASS}>{fmtEntero.format(resultado.diasTotales)}</span> días (
            <span className={NUM_CLASS}>{fmtEntero.format(resultado.filas)}</span> filas). Los días
            restantes siguen pendientes.
          </Aviso>
        ) : (
          <Aviso tono="emerald" role="status" onCerrar={() => actualizar.reset()}>
            Listo: se cargaron{" "}
            <span className={NUM_CLASS}>{fmtEntero.format(resultado.diasHechos)}</span>{" "}
            {resultado.diasHechos === 1 ? "día" : "días"} (
            <span className={NUM_CLASS}>{fmtEntero.format(resultado.filas)}</span> filas).
          </Aviso>
        ))}
    </div>
  );
}
