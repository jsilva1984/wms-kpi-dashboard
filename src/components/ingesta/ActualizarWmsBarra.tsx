"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Database,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, NUM_CLASS } from "@/components/admin/primitivas";
import {
  IngestaApiError,
  useActualizarWms,
  useEstadoIngesta,
} from "@/hooks/queries/useIngesta";
import { useImportarProduccion } from "@/hooks/queries/useProduccion";
import { useSesion } from "@/hooks/queries/useSesion";
import {
  DIAS_ACTUALIZACION,
  TABLAS_DE_MODULO,
  type DiasActualizacion,
  type Ejecucion,
  type ModuloIngesta,
  type TablaIngesta,
} from "@/schemas/ingesta/ingesta";
import { DIAS_MAX_POR_IMPORTACION } from "@/schemas/produccion/produccion";

/* ---------------- Reloj del cliente ---------------- */

/**
 * "Ahora" redondeado a `intervaloMs`, actualizado por un timer (sin pedir nada al
 * servidor). El snapshot es estable dentro de cada intervalo; en SSR devuelve 0.
 */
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

const ETIQUETA_TABLA: Record<TablaIngesta, string> = {
  grupo_pedidos: "grupos",
  tiendas_destino: "tiendas",
  grupo_tienda_pedidos: "grupo-tienda",
  pedidos_ecom: "pedidos",
  productividad: "filas de productividad",
  productividad_cd: "filas de productividad del CD",
};

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

function haceTexto(ms: number): string {
  if (ms < MIN) return "hace menos de 1 min";
  if (ms < HORA) return `hace ${Math.floor(ms / MIN)} min`;
  if (ms < DIA) {
    const h = Math.floor(ms / HORA);
    const m = Math.floor((ms % HORA) / MIN);
    return m > 0 ? `hace ${h} h ${m} min` : `hace ${h} h`;
  }
  const d = Math.floor(ms / DIA);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

type Tono = "emerald" | "amber" | "rose";

function tonoAntiguedad(ms: number): Tono {
  if (ms < 30 * MIN) return "emerald";
  if (ms < 4 * HORA) return "amber";
  return "rose";
}

const PUNTO: Record<Tono, string> = {
  emerald: "bg-emerald-500 ring-[3px] ring-emerald-500/20",
  amber: "bg-amber-500 ring-[3px] ring-amber-500/20",
  rose: "bg-rose-500 ring-[3px] ring-rose-500/20",
};

const TEXTO_TONO: Record<Tono, string> = {
  emerald: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  rose: "text-rose-600 dark:text-rose-400",
};

function totalFilas(e: Ejecucion): number {
  return Object.values(e.filas).reduce((a, b) => a + b, 0);
}

const MS_AVISO_EXITO = 8_000;

/* ---------------- Rangos (fechas ISO 'YYYY-MM-DD', aritmética UTC pura) ---------------- */

const DIA_MS = 86_400_000;

function isoAMs(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1);
}

/** Rango que termina `hoy` (AR) y tiene `dias` días inclusivos: desde = hoy − (N − 1). */
function rangoDeDias(hoy: string, dias: DiasActualizacion): { desde: string; hasta: string } {
  const desde = new Date(isoAMs(hoy) - (dias - 1) * DIA_MS).toISOString().slice(0, 10);
  return { desde, hasta: hoy };
}

/** 'YYYY-MM-DD' → 'dd/mm'. */
function ddmm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d ?? "??"}/${m ?? "??"}`;
}

type OpcionRango = {
  dias: DiasActualizacion;
  titulo: string;
  icono: LucideIcon;
  /** Borde, foco e ícono por color (Industrial Vibrant). */
  boton: string;
  iconoClase: string;
};

const OPCIONES: Record<DiasActualizacion, OpcionRango> = {
  7: {
    dias: 7,
    titulo: "Última semana",
    icono: CalendarDays,
    boton: "border-blue-500/50 bg-blue-500/5 hover:border-blue-500 focus-visible:ring-blue-500",
    iconoClase: "text-blue-500",
  },
  14: {
    dias: 14,
    titulo: "Últimos 14 días",
    icono: CalendarRange,
    boton:
      "border-violet-500/50 bg-violet-500/5 hover:border-violet-500 focus-visible:ring-violet-500",
    iconoClase: "text-violet-500",
  },
  30: {
    dias: 30,
    titulo: "Último mes",
    icono: CalendarClock,
    boton: "border-amber-500/50 bg-amber-500/5 hover:border-amber-500 focus-visible:ring-amber-500",
    iconoClase: "text-amber-500",
  },
};

const BOTON_RANGO =
  "flex w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-left transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-60";

/** Explicación corta de qué reemplaza cada rango según el módulo. */
function ExplicacionRango({
  modulo,
  dias,
  desde,
}: {
  modulo: ModuloIngesta;
  dias: DiasActualizacion;
  desde: string;
}) {
  if (modulo === "produccion") {
    const tramos = Math.ceil(dias / DIAS_MAX_POR_IMPORTACION);
    return (
      <>
        <span className="block text-xs text-muted-foreground">
          Reemplaza la productividad de esos días, por marca. Se lee en tramos de{" "}
          <span className={NUM_CLASS}>{DIAS_MAX_POR_IMPORTACION}</span> días.
        </span>
        {dias > DIAS_MAX_POR_IMPORTACION && (
          <span className="block text-xs font-medium text-amber-600 dark:text-amber-400">
            <span className={NUM_CLASS}>{tramos}</span> tramos: puede tardar varios minutos.
          </span>
        )}
      </>
    );
  }
  if (dias === 30) {
    return (
      <span className="block text-xs text-muted-foreground">
        Reemplaza todos los pedidos del módulo (últimos <span className={NUM_CLASS}>30</span>{" "}
        días).
      </span>
    );
  }
  return (
    <span className="block text-xs text-muted-foreground">
      Reemplaza solo los pedidos creados desde el <span className={NUM_CLASS}>{ddmm(desde)}</span>;
      los anteriores no se tocan.
    </span>
  );
}

/* ---------------- Subcomponentes ---------------- */

function SegundosDesde({ desde }: { desde: number }) {
  const ahora = useAhora(1_000);
  if (ahora === 0) return null;
  const seg = Math.max(0, Math.floor((ahora - desde) / 1_000));
  return <span className={cn(NUM_CLASS, "text-blue-600 dark:text-blue-400")}>{seg} s</span>;
}

function Antiguedad({ ultimaOk }: { ultimaOk: Ejecucion }) {
  const ahora = useAhora(30_000);
  const fin = Date.parse(ultimaOk.finalizadaEn ?? ultimaOk.iniciadaEn);
  const ms = ahora === 0 ? 0 : Math.max(0, ahora - fin);
  const tono = tonoAntiguedad(ms);
  const exacta = fmtFechaHora.format(new Date(fin));
  const quien = ultimaOk.iniciadoPorEmail;

  return (
    <div className="flex min-w-0 items-start gap-2.5" title={`${exacta}${quien ? ` · ${quien}` : ""}`}>
      <span aria-hidden className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", PUNTO[tono])} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">
          Datos del WMS actualizados{" "}
          <span className={cn("font-semibold", TEXTO_TONO[tono])}>{haceTexto(ms)}</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <span className={NUM_CLASS}>{exacta}</span>
          {quien && <> · por {quien}</>}
        </p>
      </div>
    </div>
  );
}

function ResumenFilas({ modulo, ultimaOk }: { modulo: ModuloIngesta; ultimaOk: Ejecucion }) {
  const tablas: readonly TablaIngesta[] = TABLAS_DE_MODULO[modulo];
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
      <Database aria-hidden className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
      {tablas.map((t, i) => (
        <span key={t}>
          {i > 0 && <span aria-hidden className="mr-1.5">·</span>}
          <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
            {fmtEntero.format(ultimaOk.filas[t] ?? 0)}
          </span>{" "}
          {ETIQUETA_TABLA[t]}
        </span>
      ))}
    </p>
  );
}

/* ---------------- Barra ---------------- */

const CAJA =
  "flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between";

export function ActualizarWmsBarra({ modulo }: { modulo: ModuloIngesta }) {
  const estadoQ = useEstadoIngesta(modulo);
  const sesion = useSesion();
  const esProduccion = modulo === "produccion";
  // Ambos hooks se llaman siempre (reglas de hooks); solo se usa el del módulo.
  const mutacion = useActualizarWms(modulo);
  const importar = useImportarProduccion();
  const [confirmando, setConfirmando] = useState(false);
  const primerRangoRef = useRef<HTMLButtonElement>(null);

  const pendiente = esProduccion ? importar.isPending : mutacion.isPending;
  const exitoso = esProduccion ? importar.isSuccess : mutacion.isSuccess;
  const submittedAt = esProduccion ? importar.submittedAt : mutacion.submittedAt;
  const errorMut: IngestaApiError | null = esProduccion ? importar.error : mutacion.error;
  const filasExito: number | null = esProduccion
    ? importar.data
      ? importar.data.filas
      : null
    : mutacion.data
      ? totalFilas(mutacion.data)
      : null;
  const { reset: resetActualizar } = mutacion;
  const { reset: resetImportar } = importar;
  const reset = esProduccion ? resetImportar : resetActualizar;

  useEffect(() => {
    if (!exitoso) return;
    const id = window.setTimeout(() => reset(), MS_AVISO_EXITO);
    return () => window.clearTimeout(id);
  }, [exitoso, reset, submittedAt]);

  // El <dialog> nativo (showModal) mueve el foco al primer focusable (la X); lo
  // llevamos a "Última semana". Este efecto corre después del showModal del hijo.
  useEffect(() => {
    if (confirmando) primerRangoRef.current?.focus();
  }, [confirmando]);

  if (estadoQ.isPending) {
    return (
      <div className={CAJA} aria-hidden>
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-muted" />
          <span className="h-4 w-64 max-w-[60vw] animate-pulse rounded bg-muted" />
        </div>
        <span className="h-9 w-48 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (estadoQ.isError) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudo consultar el estado de los datos del WMS: {estadoQ.error.message}
      </Aviso>
    );
  }

  const estado = estadoQ.data;
  if (estado === null) return null;

  const { ultimaOk, enCurso, ultimoError, puedeActualizar } = estado;
  const ocupado = enCurso !== null || pendiente;
  const emailSesion = sesion.data?.email ?? null;
  const deOtro =
    enCurso !== null &&
    enCurso.iniciadoPorEmail !== null &&
    emailSesion !== null &&
    enCurso.iniciadoPorEmail.toLowerCase() !== emailSesion.toLowerCase() &&
    !pendiente;

  // Producción por tramos: el contador corre desde el inicio de toda la importación.
  const desde =
    pendiente && submittedAt > 0
      ? esProduccion || !enCurso
        ? submittedAt
        : Date.parse(enCurso.iniciadaEn)
      : enCurso
        ? Date.parse(enCurso.iniciadaEn)
        : null;

  const progreso = esProduccion && importar.isPending ? importar.progreso : null;

  const sellers = ultimaOk?.sellersDesconocidos ?? [];
  const esAdmin = sesion.data?.esAdmin === true;

  // Solo se calcula con el diálogo abierto (cliente), evita desajustes de hidratación.
  const hoy = confirmando ? hoyArgentina() : null;

  const elegirRango = (dias: DiasActualizacion) => {
    setConfirmando(false);
    if (esProduccion) {
      importar.mutate(rangoDeDias(hoyArgentina(), dias));
    } else {
      mutacion.mutate({ dias });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <section aria-label="Datos del WMS" className={CAJA}>
        <div aria-live="polite" className="flex min-w-0 flex-col gap-1.5">
          {ocupado ? (
            <div className="flex min-w-0 items-start gap-2.5">
              <RefreshCw
                aria-hidden
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-500"
                strokeWidth={1.75}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {deOtro
                    ? `Actualizando (lo inició ${enCurso?.iniciadoPorEmail ?? "otra persona"})…`
                    : "Actualizando desde el WMS…"}
                </p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  {progreso && (
                    <>
                      <span className="font-medium text-violet-600 dark:text-violet-400">
                        Tramo <span className={NUM_CLASS}>{progreso.tramoActual}</span> de{" "}
                        <span className={NUM_CLASS}>{progreso.totalTramos}</span>
                        {progreso.tramo && (
                          <>
                            {" "}
                            (
                            <span className={NUM_CLASS}>
                              {ddmm(progreso.tramo.desde)} – {ddmm(progreso.tramo.hasta)}
                            </span>
                            )
                          </>
                        )}
                      </span>
                      <span aria-hidden>·</span>
                    </>
                  )}
                  <span>{enCurso?.paso ?? (progreso ? "Leyendo…" : "Iniciando…")}</span>
                  {desde !== null && (
                    <>
                      <span aria-hidden>·</span>
                      <SegundosDesde desde={desde} />
                    </>
                  )}
                </p>
              </div>
            </div>
          ) : ultimaOk ? (
            <Antiguedad ultimaOk={ultimaOk} />
          ) : (
            <div className="flex items-center gap-2.5">
              <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", PUNTO.rose)} />
              <p className="text-sm font-medium text-foreground">
                Todavía no se leyeron datos del WMS para este módulo.
              </p>
            </div>
          )}
          {ultimaOk && <ResumenFilas modulo={modulo} ultimaOk={ultimaOk} />}
        </div>

        {puedeActualizar && (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            disabled={ocupado}
            aria-busy={ocupado}
            className={cn(BOTON_PRIMARIO, "shrink-0 self-start sm:self-auto")}
          >
            <RefreshCw
              aria-hidden
              className={cn("h-4 w-4", ocupado && "animate-spin")}
              strokeWidth={1.75}
            />
            {ocupado ? "Actualizando…" : "Actualizar desde WMS"}
          </button>
        )}
      </section>

      {errorMut ? (
        <Aviso tono="rose" role="alert" onCerrar={() => reset()}>
          {errorMut.message}
          {errorMut instanceof IngestaApiError &&
            errorMut.codigo === "MUY_PRONTO" &&
            errorMut.reintentarEnSeg !== undefined && (
              <>
                {" "}
                Podés reintentar en{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(errorMut.reintentarEnSeg)}</span> s.
              </>
            )}
          {esProduccion && importar.progreso && importar.progreso.tramosCompletados > 0 && (
            <>
              {" "}
              Se confirmaron{" "}
              <span className={NUM_CLASS}>{importar.progreso.tramosCompletados}</span> de{" "}
              <span className={NUM_CLASS}>{importar.progreso.totalTramos}</span> tramos (
              <span className={NUM_CLASS}>{fmtEntero.format(importar.progreso.filas)}</span>{" "}
              filas).
            </>
          )}
        </Aviso>
      ) : (
        ultimoError &&
        !ocupado && (
          <Aviso tono="amber" role="status">
            La última actualización falló
            {" ("}
            <span className={NUM_CLASS}>
              {fmtFechaHora.format(new Date(ultimoError.finalizadaEn ?? ultimoError.iniciadaEn))}
            </span>
            {"): "}
            {ultimoError.error ?? "error desconocido."}
          </Aviso>
        )
      )}

      {exitoso && filasExito !== null && (
        <Aviso tono="emerald" role="status" onCerrar={() => reset()}>
          Datos actualizados:{" "}
          <span className={NUM_CLASS}>{fmtEntero.format(filasExito)}</span> filas.
        </Aviso>
      )}

      {esAdmin && sellers.length > 0 && (
        <Aviso tono="amber" role="status">
          {modulo === "produccion"
            ? "Hay productividad de marcas del WMS sin marca dada de alta"
            : "Hay pedidos de sellers sin marca dada de alta"}{" "}
          ({sellers.join(", ")}). Quedaron en
          &apos;Sin seller&apos;. Dalos de alta en{" "}
          <Link
            href="/admin/marcas"
            className="font-semibold underline underline-offset-2 hover:opacity-80"
          >
            Administración → Marcas
          </Link>
          .
        </Aviso>
      )}

      <Dialogo
        abierto={confirmando}
        onCerrar={() => setConfirmando(false)}
        titulo="Actualizar desde WMS"
        acento="blue"
        descripcion={
          esProduccion
            ? "Elegí el rango de productividad a leer del WMS."
            : "Elegí el rango de pedidos a leer del WMS. Tarda hasta 1 o 2 minutos."
        }
      >
        {hoy !== null && (
          <div role="group" aria-label="Rango a actualizar" className="flex flex-col gap-2.5">
            {DIAS_ACTUALIZACION.map((dias, i) => {
              const op = OPCIONES[dias];
              const Icono = op.icono;
              const rango = rangoDeDias(hoy, dias);
              return (
                <button
                  key={dias}
                  ref={i === 0 ? primerRangoRef : undefined}
                  type="button"
                  autoFocus={i === 0}
                  disabled={ocupado}
                  onClick={() => elegirRango(dias)}
                  className={cn(BOTON_RANGO, op.boton)}
                >
                  <Icono
                    aria-hidden
                    className={cn("mt-0.5 h-5 w-5 shrink-0", op.iconoClase)}
                    strokeWidth={1.75}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-semibold text-foreground">{op.titulo}</span>
                    <span className={cn(NUM_CLASS, "text-xs font-medium text-foreground/80")}>
                      {ddmm(rango.desde)} – {ddmm(rango.hasta)}
                    </span>
                    <ExplicacionRango modulo={modulo} dias={dias} desde={rango.desde} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setConfirmando(false)}
            className={BOTON_SECUNDARIO}
          >
            Cancelar
          </button>
        </div>
      </Dialogo>
    </div>
  );
}
